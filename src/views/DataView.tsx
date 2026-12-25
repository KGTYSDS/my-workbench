import { useEffect, useRef, useState } from 'react';
import {
  Check, Database, Download, FileJson, FileText, FolderOpen, FolderSync, HardDrive, History,
  ListPlus, Plus, RotateCcw, Save, Trash2, Upload,
} from 'lucide-react';
import { Button, FormField, Modal, PageIntro } from '../components/ui';
import { ProjectHub } from '../components/ProjectHub';
import { formatDateTime, formatISO, timestampSlug } from '../domain/dates';
import { parseWorkbench, serializeWorkbench } from '../domain/markdown';
import { SOURCE_FILES, type DoneItem, type MarkdownFiles, type ReportMaterials, type UpcomingItem } from '../domain/model';
import { downloadText } from '../lib/download';
import {
  forgetDirectoryHandle, pickDataFolder, readMarkdownFileList, readMarkdownFolder,
  recallDirectoryHandle, rememberDirectoryHandle, supportsFolderSync, writeMarkdownFolder,
} from '../lib/folderSync';
import { LEGACY_PROJECT_ID, folderHandleKeyForProject, stateKeyForProject } from '../store/projectKeys';
import { diskSyncStatus } from '../store/folderSyncStatus';
import { useWorkbench } from '../store/WorkbenchContext';

type MaterialMode = 'done' | 'upcoming' | 'closing';

// 文件夹句柄保存在组件之外：在视图之间切换时不会丢失，本次页面会话内无需重新选择。
const cachedFolderHandles = new Map<string, FileSystemDirectoryHandle>();

function parsedFilesToState(files: MarkdownFiles) {
  const next = parseWorkbench(files);
  if (!next.tasks.length) throw new Error('所选 Markdown 中没有解析到任务，请确认选择了正确的「数据」文件夹。');
  const stamp = new Date().toISOString();
  next.meta = { updatedAt: stamp, seededAt: stamp };
  return next;
}

export function DataView() {
  const { state, dispatch, savedAt, storageBytes, persistenceError, snapshots, notify, createSnapshot, restoreSnapshot, replaceWithBackup, resetToSeed, exportJson, importJson, folderSync, markFolderSynced, project } = useWorkbench();
  const projectId = project.id;
  const stateKey = stateKeyForProject(projectId);
  const handleKey = folderHandleKeyForProject(projectId);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const markdownInputRef = useRef<HTMLInputElement>(null);
  const [folderHandle, setFolderHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [folderChecked, setFolderChecked] = useState(false);
  const [busy, setBusy] = useState<'connect' | 'write' | 'md' | ''>('');
  const [materialsMode, setMaterialsMode] = useState<MaterialMode | null>(null);
  const filesMarkdown = serializeWorkbench(state);
  const localSaved = !persistenceError;
  const diskStatus = diskSyncStatus(state, folderSync);
  const lastSyncAction = folderSync?.operation === 'read' ? '读取' : '写回';

  useEffect(() => {
    let cancelled = false;
    if (!supportsFolderSync()) { setFolderChecked(true); return undefined; }
    const cached = cachedFolderHandles.get(projectId) ?? null;
    setFolderHandle(cached);
    if (cached) {
      setFolderChecked(true);
      return undefined;
    }
    setFolderChecked(false);
    const request = projectId === LEGACY_PROJECT_ID ? recallDirectoryHandle() : recallDirectoryHandle(handleKey);
    request.then((handle) => {
      if (!cancelled) {
        if (handle) cachedFolderHandles.set(projectId, handle);
        setFolderHandle(handle);
        setFolderChecked(true);
      }
    }).catch(() => { if (!cancelled) setFolderChecked(true); });
    return () => { cancelled = true; };
  }, [projectId, handleKey]);

  function usePickedHandle(handle: FileSystemDirectoryHandle) {
    cachedFolderHandles.set(projectId, handle);
    setFolderHandle(handle);
    if (projectId === LEGACY_PROJECT_ID) void rememberDirectoryHandle(handle);
    else void rememberDirectoryHandle(handle, handleKey);
  }

  async function connectFolder() {
    setBusy('connect');
    try {
      const handle = await pickDataFolder();
      const files = await readMarkdownFolder(handle);
      const next = parsedFilesToState(files);
      if (!window.confirm(`已读取文件夹「${handle.name}」中的 ${Object.keys(files).length} 个 Markdown 文件。\n将用它们替换当前项目「${project.name}」在浏览器里的数据（替换前会自动保存快照），继续吗？`)) return;
      replaceWithBackup(next, '从本地文件夹导入前自动备份');
      usePickedHandle(handle);
      markFolderSynced(next, { operation: 'read', folderName: handle.name, fileCount: Object.keys(files).length });
      notify(`已连接「${handle.name}」并导入 ${next.tasks.length} 条任务`);
    } catch (error) {
      if ((error as DOMException)?.name !== 'AbortError') notify(readError(error), 'error');
    } finally { setBusy(''); }
  }

  async function importMarkdownFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy('md');
    try {
      const next = parsedFilesToState(await readMarkdownFileList(files));
      replaceWithBackup(next, '导入 Markdown 前自动备份');
      notify(`已从 ${files.length} 个 Markdown 文件导入 ${next.tasks.length} 条任务`);
    } catch (error) {
      notify(readError(error), 'error');
    } finally { setBusy(''); if (markdownInputRef.current) markdownInputRef.current.value = ''; }
  }

  async function writeFolder() {
    setBusy('write');
    try {
      const handle = folderHandle ?? await pickDataFolder();
      if (!folderHandle) usePickedHandle(handle);
      if (!window.confirm(`将当前项目「${project.name}」的浏览器数据写回文件夹「${handle.name}」中的 ${SOURCE_FILES.length} 个 Markdown 文件。\n\n写入前会先在该文件夹内建立 _前端同步备份_时间戳 备份。确认写回吗？`)) return;
      // 以发起写回时的快照作为磁盘版本；若写入期间这里又有新编辑，则当前版本会自动显示为“未回写”。
      const snapshot = state;
      const result = await writeMarkdownFolder(handle, serializeWorkbench(snapshot));
      markFolderSynced(snapshot, { operation: 'write', folderName: handle.name, fileCount: result.written.length, backupDir: result.backupDir });
      notify(`已写回 ${result.written.length} 个 Markdown 文件，备份目录：${result.backupDir}`);
    } catch (error) {
      if ((error as DOMException)?.name !== 'AbortError') notify(readError(error), 'error');
    } finally { setBusy(''); }
  }

  async function disconnectFolder() {
    if (projectId === LEGACY_PROJECT_ID) await forgetDirectoryHandle();
    else await forgetDirectoryHandle(handleKey);
    cachedFolderHandles.delete(projectId);
    setFolderHandle(null);
    notify(`已断开项目「${project.name}」的数据文件夹；浏览器本地数据仍然保留`, 'info');
  }

  function exportBackup() {
    downloadText(`项目工作台_备份_${timestampSlug()}.json`, exportJson(), 'application/json;charset=utf-8');
    notify('已下载 JSON 完整备份');
  }

  async function importBackupFile(file: File | undefined) {
    if (!file) return;
    try {
      importJson(await file.text());
    } catch (error) {
      notify(`导入失败：${readError(error)}`, 'error');
    } finally { if (jsonInputRef.current) jsonInputRef.current.value = ''; }
  }

  function downloadAllMarkdown() {
    SOURCE_FILES.forEach((name, index) => {
      window.setTimeout(() => downloadText(name, filesMarkdown[name]), index * 180);
    });
    notify(`已开始下载 ${SOURCE_FILES.length} 个 Markdown 文件；如浏览器询问是否允许下载多个文件，请选择允许`);
  }

  function handleReset() {
    if (!window.confirm(`将项目「${project.name}」在浏览器中的台账恢复为初始数据？\n当前数据会先保存为快照，可在本页恢复；不会改动磁盘原文。`)) return;
    resetToSeed();
  }

  function saveMaterials(next: ReportMaterials) {
    dispatch({ type: 'materials/set', materials: next });
    setMaterialsMode(null);
    notify('已保存汇报素材改动');
  }

  const storageKb = Math.max(0.1, storageBytes / 1024);

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="LOCAL DATA HUB"
        title="数据与口径"
        description="纯前端、零后端。数据默认保存在浏览器 localStorage；也可以导出文件，或经你授权后与本地 Markdown 文件夹同步。"
      />

      <ProjectHub />

      {persistenceError && <div className="form-error prominent">{persistenceError}</div>}

      <div className="storage-hero">
        <div className="storage-hero-main">
          <span className="hero-icon"><HardDrive size={24} /></span>
          <div><div className="eyebrow">LOCAL FIRST · 自动保存</div><h2>浏览器本地存储</h2><p>每次编辑立即写入 localStorage，刷新或关闭页面后再次打开会自动恢复，无需点击提交。</p></div>
        </div>
        <div className="storage-metrics">
          <div><small>浏览器保存状态</small><strong className={localSaved ? 'ok-text' : 'error-text'}><i />{localSaved ? '已保存' : '保存失败'}</strong></div>
          <div><small>最近写入</small><strong>{formatDateTime(savedAt)}</strong></div>
          <div><small>数据体积</small><strong>{storageKb.toFixed(1)} KB</strong></div>
          <div><small>历史快照</small><strong>{snapshots.length} / 8</strong></div>
        </div>
        <code>{stateKey}</code>
      </div>

      <section className={`disk-state-panel is-${diskStatus}`} aria-label="磁盘同步状态" data-testid="disk-state-panel">
        <div className="disk-state-main">
          <span className="disk-state-icon"><FolderSync size={23} /></span>
          <div>
            <div className="eyebrow">DISK MIRROR · 手动写回</div>
            <h2>{diskStatus === 'synced'
              ? (folderSync?.operation === 'read' ? '已从文件夹读取，浏览器与磁盘内容一致' : '最近一次写回成功，浏览器与磁盘内容一致')
              : diskStatus === 'pending'
                ? `浏览器数据已更新，磁盘 Markdown 尚未${lastSyncAction === '读取' ? '更新' : '重新写回'}`
                : '当前数据只在这个浏览器，尚未写回磁盘文件夹'}</h2>
            <p>{diskStatus === 'synced'
              ? '浏览器自动保存与磁盘写回是两回事：这里一致只表示上次读取/写回后没有再编辑。之后每次编辑都会立刻保存在浏览器，并把磁盘状态标为“未回写”，直到你再次确认写回。'
              : diskStatus === 'pending'
                ? `你在上次${lastSyncAction}后有了新的编辑。修改已经自动保存在浏览器，但磁盘里的 Markdown 仍是上次的版本；请点击下方「${folderHandle ? '把当前数据写回文件夹' : '选择文件夹并写回'}」并确认。`
                : 'localStorage 随浏览器保存，刷新或重开不丢；清理站点数据可能丢失，而且磁盘原文不会自动更新。想保留现状请选择数据文件夹并写回；注意「连接并读取」会用磁盘内容替换浏览器数据。'}</p>
          </div>
          <span className={`disk-state-tag is-${diskStatus}`}><i />{diskStatus === 'synced' ? '磁盘已同步' : diskStatus === 'pending' ? '磁盘未回写' : '磁盘未写回'}</span>
        </div>
        <div className="disk-state-meta">
          <div><small>浏览器版本（自动保存）</small><strong>{formatDateTime(savedAt)}</strong></div>
          <div><small>{diskStatus === 'pending' ? '磁盘仍是上次对齐的版本' : '最近一次成功对齐磁盘'}</small><strong>{folderSync ? `${folderSync.folderName} · ${formatDateTime(folderSync.lastSyncedAt)}` : '还没有磁盘同步记录'}</strong></div>
          <div><small>操作方式</small><strong>{diskStatus === 'synced' && folderSync ? `${folderSync.operation === 'read' ? '读取' : '写回'} ${folderSync.fileCount} 个 Markdown` : '需手动点击下方写回按钮并确认'}</strong></div>
        </div>
      </section>

      <div className="data-grid">
        <section className="panel">
          <header className="panel-head"><div><h2>备份与迁移</h2><p>换电脑、换浏览器或清理站点数据前，先导出一份完整 JSON。</p></div><FileJson size={20} className="head-icon" /></header>
          <div className="action-list">
            <div className="action-row"><span className="action-icon teal"><Download size={18} /></span><div><b>导出完整 JSON 备份</b><small>包含任务、里程碑、风险、插单、待拍板、汇报素材与周报正文</small></div><Button size="sm" onClick={exportBackup}>导出 JSON</Button></div>
            <div className="action-row"><span className="action-icon blue"><Upload size={18} /></span><div><b>导入 JSON 备份</b><small>恢复之前导出的完整数据；导入前自动保留当前快照</small></div><input ref={jsonInputRef} type="file" accept=".json,application/json" hidden onChange={(e) => void importBackupFile(e.target.files?.[0])} /><Button size="sm" onClick={() => jsonInputRef.current?.click()}>导入 JSON</Button></div>
            <div className="action-row"><span className="action-icon amber"><Save size={18} /></span><div><b>保存当前快照</b><small>最多保留最近 8 份，仅属于当前项目；删除、重置、导入等操作也会自动留档</small></div><Button size="sm" icon={<Plus size={14} />} onClick={() => createSnapshot('手动快照')}>立即快照</Button></div>
            <div className="action-row"><span className="action-icon red"><RotateCcw size={18} /></span><div><b>重置为初始数据</b><small>{project.initial === 'blank' ? '清空为新建时的空白模板' : '恢复到该项目的初始台账'}；仅影响当前项目的浏览器本地数据，不会改动磁盘原文</small></div><Button size="sm" variant="danger" onClick={handleReset}>重置数据</Button></div>
          </div>
        </section>

        <section className="panel">
          <header className="panel-head"><div><h2>本地文件夹同步</h2><p>仅当前项目「{project.name}」使用此文件夹授权；浏览器经你授权后可直接读写 Markdown，无需任何后端服务。</p></div><FolderSync size={20} className="head-icon" /></header>
          <div className="folder-status-card">
            <span className={`folder-badge ${folderHandle ? 'is-connected' : ''}`}><FolderOpen size={22} /></span>
            <div>
              <b>{folderHandle ? `已记住文件夹：${folderHandle.name}` : folderChecked ? '尚未连接数据文件夹' : '正在检查已记住的文件夹…'}</b>
              <small>{supportsFolderSync() ? '支持 Chrome / Edge 的 File System Access API；数据全程留在本机。' : '当前浏览器不支持直接写文件夹，可使用导入 Markdown 文件与下载备份。'}</small>
            </div>
          </div>
          <div className="folder-actions">
            <Button variant="primary" icon={<FolderOpen size={16} />} disabled={!supportsFolderSync() || busy !== ''} onClick={() => void connectFolder()}>{busy === 'connect' ? '读取中…' : '连接并读取“数据”文件夹'}</Button>
            <Button icon={<FolderSync size={16} />} disabled={!supportsFolderSync() || busy !== ''} onClick={() => void writeFolder()}>{busy === 'write' ? '写回中…' : folderHandle ? '把当前数据写回文件夹' : '选择文件夹并写回'}</Button>
            {folderHandle && <Button variant="ghost" onClick={() => void disconnectFolder()}>断开</Button>}
          </div>
          <p className="folder-tip"><b>工作方式：</b>「连接并读取」会用所选文件夹的 {SOURCE_FILES.length} 个 Markdown 替换浏览器数据；平时编辑仍然自动存 localStorage，只有点击「写回文件夹」才会修改磁盘原文，写回前自动在所选文件夹内保存 <code>_前端同步备份_时间戳</code>。写回或读取失败、取消时不会被标记为已同步；外部程序改写磁盘文件不会自动侦测，请以磁盘文件为准时重新读取。</p>
          <div className="fallback-import">
            <input ref={markdownInputRef} type="file" accept=".md,text/markdown" multiple hidden onChange={(e) => void importMarkdownFiles(e.target.files)} />
            <Button size="sm" variant="ghost" icon={<Upload size={14} />} disabled={busy !== ''} onClick={() => markdownInputRef.current?.click()}>{busy === 'md' ? '解析中…' : `或者：选择 ${SOURCE_FILES.length} 个 Markdown 文件导入`}</Button>
            <Button size="sm" variant="ghost" icon={<Download size={14} />} onClick={downloadAllMarkdown}>下载 {SOURCE_FILES.length} 个 Markdown</Button>
          </div>
        </section>

        <section className="panel materials-panel">
          <header className="panel-head"><div><h2>汇报素材</h2><p>周报第一段「本周已完成」和第四段「后续安排」的取数来源。</p></div><FileText size={20} className="head-icon" /></header>
          <div className="action-list">
            <div className="action-row"><span className="action-icon teal"><Check size={18} /></span><div><b>已完成事项</b><small>{state.materials.done.length} 项 · 作为周报「本周已完成」取前 3 条，建议把本周最值得报的成果排前面</small></div><Button size="sm" onClick={() => setMaterialsMode('done')}>编辑清单</Button></div>
            <div className="action-row"><span className="action-icon blue"><ListPlus size={18} /></span><div><b>后续安排</b><small>{state.materials.upcoming.length} 项 · 按时间顺序排列</small></div><Button size="sm" onClick={() => setMaterialsMode('upcoming')}>编辑清单</Button></div>
            <div className="action-row"><span className="action-icon amber"><FileText size={18} /></span><div><b>收尾语</b><small>{state.materials.closing || '以上，请指示。'}</small></div><Button size="sm" onClick={() => setMaterialsMode('closing')}>编辑收尾</Button></div>
          </div>
        </section>

        <section className="panel snapshots-panel">
          <header className="panel-head"><div><h2>历史快照</h2><p>快照保存在本浏览器的 localStorage；最多保留最近 8 份。</p></div><History size={20} className="head-icon" /></header>
          {snapshots.length ? (
            <div className="snapshot-list">
              {snapshots.map((snap) => (
                <div className="snapshot-row" key={snap.id}>
                  <span className="snapshot-dot" />
                  <div><b>{snap.label}</b><small>{formatDateTime(snap.createdAt)} · {snap.state.tasks.length} 条任务 / {snap.state.risks.length} 条风险</small></div>
                  <Button size="sm" onClick={() => { if (window.confirm(`恢复到「${snap.label}」(${formatDateTime(snap.createdAt)})？\n当前数据会先自动备份成新快照。`)) restoreSnapshot(snap.id); }}>恢复</Button>
                </div>
              ))}
            </div>
          ) : <div className="inline-empty">还没有快照。点击「立即快照」或执行重置、导入等操作时会自动创建。</div>}
        </section>
      </div>

      <section className="panel rule-panel">
        <header className="panel-head"><div><h2>口径速查</h2><p>看数之前先统一口径，避免把不同性质的延期混在一起。</p></div><Database size={20} className="head-icon" /></header>
        <div className="rule-grid">
          <div><b>W1 基准日</b><p>当前项目为 {project.w1Anchor}。计划日期 = 项目基准日 + 周数 × 7 天，甘特周轴也从这里推算；可在项目设置中按项目分别调整。</p></div>
          <div><b>基线漂移</b><p>当前承诺 − 计划完成（天）。属于管理层 / 客户侧重新认账的延期；正式批准后可用「接受为新基线」归零。</p></div>
          <div><b>执行延期</b><p>今天 − 当前承诺（天）。仅在未完成且填写了当前承诺时计算；基线日期不会被自动当作承诺。</p></div>
          <div><b>WSJF 优先级</b><p>价值分（1–5）× 紧急度（1–3）÷ 预估人天，分值越大越优先。</p></div>
          <div><b>进周报</b><p>风险台账勾选「进入周报」的未关闭高优先风险进入草稿第三段；待答复事项进入第五段。</p></div>
          <div><b>存储边界</b><p>同一浏览器内再按项目隔离 localStorage、快照、磁盘同步状态与文件夹授权。清理站点数据会清掉这些本地副本，请定期导出 JSON；磁盘 Markdown 只在你点击写回并确认后变化，不会自动监视文件夹。</p></div>
        </div>
      </section>

      {materialsMode && (
        <MaterialsEditor
          mode={materialsMode}
          materials={state.materials}
          onClose={() => setMaterialsMode(null)}
          onSave={saveMaterials}
        />
      )}
    </div>
  );
}

function readError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface MaterialsEditorProps {
  mode: MaterialMode;
  materials: ReportMaterials;
  onClose: () => void;
  onSave: (materials: ReportMaterials) => void;
}

function MaterialsEditor({ mode, materials, onClose, onSave }: MaterialsEditorProps) {
  const [done, setDone] = useState<DoneItem[]>(() => materials.done.map((x) => ({ ...x })));
  const [upcoming, setUpcoming] = useState<UpcomingItem[]>(() => materials.upcoming.map((x) => ({ ...x })));
  const [closing, setClosing] = useState(materials.closing);
  const title = mode === 'done' ? '编辑已完成事项' : mode === 'upcoming' ? '编辑后续安排' : '编辑收尾语';

  function submit() {
    onSave({
      done: done.map((r) => ({ item: r.item.trim(), result: r.result.trim(), completedAt: r.completedAt.trim() })),
      upcoming: upcoming.map((r) => ({ date: r.date.trim(), plan: r.plan.trim(), note: r.note.trim() })),
      closing: closing.trim() || '以上，请指示。',
    });
  }

  return (
    <Modal open size="xl" eyebrow="REPORT MATERIALS" title={title} onClose={onClose}
      footer={<><span className="spacer" /><Button onClick={onClose}>取消</Button><Button variant="primary" icon={<Check size={16} />} onClick={submit}>保存改动</Button></>}
    >
      {mode === 'closing' ? (
        <FormField label="收尾语" hint="显示在周报正文最后一行"><textarea rows={3} value={closing} onChange={(e) => setClosing(e.target.value)} /></FormField>
      ) : mode === 'done' ? (
        <div className="material-editor">
          <div className="material-head done-cols"><span>事项</span><span>一句话结果</span><span>完成日</span><span /></div>
          {done.map((row, index) => (
            <div className="material-row done-cols" key={index}>
              <input aria-label={`第 ${index + 1} 项事项`} value={row.item} placeholder="事项" onChange={(e) => setDone(done.map((r, i) => i === index ? { ...r, item: e.target.value } : r))} />
              <input aria-label={`第 ${index + 1} 项结果`} value={row.result} placeholder="一句话说明结果" onChange={(e) => setDone(done.map((r, i) => i === index ? { ...r, result: e.target.value } : r))} />
              <input aria-label={`第 ${index + 1} 项完成日`} value={row.completedAt} placeholder="YYYY-MM-DD" onChange={(e) => setDone(done.map((r, i) => i === index ? { ...r, completedAt: e.target.value } : r))} />
              <button type="button" className="icon-btn danger" aria-label={`删除第 ${index + 1} 项`} onClick={() => setDone(done.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
            </div>
          ))}
          <Button icon={<Plus size={15} />} onClick={() => setDone([...done, { item: '', result: '', completedAt: formatISO(new Date()) }])}>添加已完成事项</Button>
          <p className="material-tip">周报「本周已完成」取前 3 条。建议写清交付成果与可验证结果、如实填写完成日，并把本周最值得汇报的成果排在最前；如需调整顺序，可删除条目后重新添加。</p>
        </div>
      ) : (
        <div className="material-editor">
          <div className="material-head next-cols"><span>日期</span><span>安排</span><span>说明</span><span /></div>
          {upcoming.map((row, index) => (
            <div className="material-row next-cols" key={index}>
              <input aria-label={`第 ${index + 1} 项日期`} value={row.date} placeholder="如 12/25 或 1 月" onChange={(e) => setUpcoming(upcoming.map((r, i) => i === index ? { ...r, date: e.target.value } : r))} />
              <input aria-label={`第 ${index + 1} 项安排`} value={row.plan} placeholder="安排" onChange={(e) => setUpcoming(upcoming.map((r, i) => i === index ? { ...r, plan: e.target.value } : r))} />
              <input aria-label={`第 ${index + 1} 项说明`} value={row.note} placeholder="补充说明" onChange={(e) => setUpcoming(upcoming.map((r, i) => i === index ? { ...r, note: e.target.value } : r))} />
              <button type="button" className="icon-btn danger" aria-label={`删除第 ${index + 1} 项`} onClick={() => setUpcoming(upcoming.filter((_, i) => i !== index))}><Trash2 size={15} /></button>
            </div>
          ))}
          <Button icon={<Plus size={15} />} onClick={() => setUpcoming([...upcoming, { date: '', plan: '', note: '' }])}>添加后续安排</Button>
          <p className="material-tip">周报草稿取前 3 条，按时间先后顺序排列。</p>
        </div>
      )}
    </Modal>
  );
}

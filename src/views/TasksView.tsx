import { useMemo, useState } from 'react';
import { Check, Download, Pencil, Plus, RotateCcw, Search, Trash2, UserRound } from 'lucide-react';
import { HealthBadge, StatusBadge } from '../components/badges';
import { Button, EmptyState, FormField, FormSection, Modal, PageIntro } from '../components/ui';
import { deriveTasks } from '../domain/derive';
import { formatISO } from '../domain/dates';
import { serializeTasks } from '../domain/markdown';
import { TASK_PRIORITIES, TASK_STATUSES, TASK_TYPES, type Task } from '../domain/model';
import { downloadText } from '../lib/download';
import { useWorkbench } from '../store/WorkbenchContext';

type SortKey = 'id' | 'planEnd' | 'promise' | 'overdue' | 'owner';

const emptyFilters = { query: '', stage: '', status: '', owner: '', type: '', overdueOnly: false, sort: 'id' as SortKey };

function nextTaskId(tasks: Task[]): string {
  const ids = new Set(tasks.map((t) => t.id));
  for (let i = 1; i < 1000; i += 1) {
    const id = `TNEW-${String(i).padStart(2, '0')}`;
    if (!ids.has(id)) return id;
  }
  return `TNEW-${Date.now()}`;
}

function blankTask(tasks: Task[]): Task {
  return {
    id: nextTaskId(tasks),
    stage: tasks[0]?.stage ?? '',
    name: '',
    deliverable: '',
    dependency: '',
    owner: '',
    priority: 'T1',
    startWeek: null,
    endWeek: null,
    planStart: '',
    planEnd: '',
    status: '未开始',
    progress: null,
    milestone: '',
    taskType: '计划内',
    delayReason: '',
    blocker: '',
    currentPromise: '',
    completedAt: '',
    note: '',
  };
}

export function TasksView() {
  const { state, dispatch, notify } = useWorkbench();
  const [filters, setFilters] = useState(emptyFilters);
  const [editing, setEditing] = useState<Task | null>(null);
  const [isNew, setIsNew] = useState(false);
  const insights = useMemo(() => deriveTasks(state.tasks), [state.tasks]);
  const stages = useMemo(() => [...new Set(state.tasks.map((t) => t.stage).filter(Boolean))], [state.tasks]);
  const owners = useMemo(() => [...new Set(state.tasks.map((t) => t.owner).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh')), [state.tasks]);
  const types = useMemo(() => [...new Set(state.tasks.map((t) => t.taskType).filter(Boolean))], [state.tasks]);

  const visible = useMemo(() => {
    const query = filters.query.trim().toLowerCase();
    const list = insights.filter(({ task, overdue }) => {
      if (filters.stage && task.stage !== filters.stage) return false;
      if (filters.status && task.status !== filters.status) return false;
      if (filters.owner && task.owner !== filters.owner) return false;
      if (filters.type && task.taskType !== filters.type) return false;
      if (filters.overdueOnly && overdue <= 0) return false;
      if (query && !`${task.id} ${task.name} ${task.deliverable} ${task.owner} ${task.stage}`.toLowerCase().includes(query)) return false;
      return true;
    });
    return list.slice().sort((a, b) => {
      if (filters.sort === 'planEnd') return (a.planEnd?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.planEnd?.getTime() ?? Number.MAX_SAFE_INTEGER);
      if (filters.sort === 'promise') return (a.promise?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.promise?.getTime() ?? Number.MAX_SAFE_INTEGER);
      if (filters.sort === 'overdue') return b.overdue - a.overdue;
      if (filters.sort === 'owner') return (a.task.owner || 'zzz').localeCompare(b.task.owner || 'zzz', 'zh');
      return a.task.id.localeCompare(b.task.id, undefined, { numeric: true });
    });
  }, [filters, insights]);

  const hasFilter = Boolean(filters.query || filters.stage || filters.status || filters.owner || filters.type || filters.overdueOnly || filters.sort !== 'id');

  function openEdit(task: Task) {
    setEditing({ ...task });
    setIsNew(false);
  }

  function saveTask(task: Task, previousId?: string) {
    dispatch({ type: 'task/upsert', task, previousId });
    setEditing(null);
    notify(previousId ? `已保存 ${task.id}，修改已写入浏览器本地存储` : `已新增任务 ${task.id}`);
  }

  function deleteTask(task: Task) {
    if (!window.confirm(`确认删除任务 ${task.id}「${task.name}」？删除前会自动保存快照，可在「数据与口径」恢复。`)) return;
    dispatch({ type: 'task/delete', id: task.id });
    setEditing(null);
    notify(`已删除 ${task.id}，可在数据页通过快照恢复`, 'info');
  }

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="DELIVERY LEDGER"
        title="任务台账"
        description="两套日期分开看：计划完成是冻结基线，当前承诺是例会上重新认账的日期。点击任意行即可编辑。"
        actions={<>
          <Button icon={<Download size={16} />} onClick={() => { downloadText('01_任务台账.md', serializeTasks(state.tasks, formatISO(new Date()))); notify('已导出 01_任务台账.md'); }}>导出 Markdown</Button>
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => { setEditing(blankTask(state.tasks)); setIsNew(true); }}>新增任务</Button>
        </>}
      />

      <section className="panel data-panel">
        <div className="filter-bar">
          <div className="search-box">
            <Search size={16} />
            <input aria-label="搜索任务" placeholder="搜编号、任务名、负责人、交付物…" value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
          </div>
          <select aria-label="按阶段筛选" value={filters.stage} onChange={(e) => setFilters({ ...filters, stage: e.target.value })}>
            <option value="">全部阶段</option>
            {stages.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="按状态筛选" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">全部状态</option>
            {[...new Set([...TASK_STATUSES, ...state.tasks.map((t) => t.status)])].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="按负责人筛选" value={filters.owner} onChange={(e) => setFilters({ ...filters, owner: e.target.value })}>
            <option value="">全部负责人</option>
            {owners.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="按类型筛选" value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}>
            <option value="">全部类型</option>
            {types.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="排序方式" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value as SortKey })}>
            <option value="id">按编号</option>
            <option value="planEnd">按计划完成</option>
            <option value="promise">按承诺日期</option>
            <option value="overdue">按逾期天数</option>
            <option value="owner">按负责人</option>
          </select>
          <label className="check-chip"><input type="checkbox" checked={filters.overdueOnly} onChange={(e) => setFilters({ ...filters, overdueOnly: e.target.checked })} />只看逾期</label>
          {hasFilter && <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={() => setFilters(emptyFilters)}>重置</Button>}
          <span className="result-count">显示 {visible.length} / {state.tasks.length}</span>
        </div>

        <div className="table-scroll">
          <table className="data-table task-table">
            <thead>
              <tr><th>编号</th><th>任务</th><th>负责人</th><th>优先级</th><th>计划完成</th><th>当前承诺</th><th>状态</th><th>健康度</th><th aria-label="编辑" /></tr>
            </thead>
            <tbody>
              {visible.map((item) => {
                const t = item.task;
                return (
                  <tr key={t.id} tabIndex={0} onClick={() => openEdit(t)} onKeyDown={(e) => { if (e.key === 'Enter') openEdit(t); }}>
                    <td><span className="mono-id">{t.id}</span></td>
                    <td className="task-main-cell">
                      <strong>{t.name || '未命名任务'}</strong>
                      <div className="task-subline"><span>{t.stage || '未分组'}</span>{t.progress !== null && <span className="progress-inline"><i style={{ width: `${Math.round(t.progress * 100)}%` }} /></span>}<span>{t.progress !== null ? `${Math.round(t.progress * 100)}%` : '未填报进度'}</span></div>
                    </td>
                    <td><span className="owner-chip"><UserRound size={13} />{t.owner || '待定'}</span></td>
                    <td><span className={`priority-tag priority-${t.priority || 'T1'}`}>{t.priority || '—'}</span></td>
                    <td className="mono-cell">{t.planEnd || '未排期'}</td>
                    <td className="mono-cell promise-cell">{t.currentPromise || '—'}{item.drift > 0 && <span className="drift-tag">+{item.drift}天</span>}</td>
                    <td><StatusBadge status={t.status} />{t.status === '已完成' && <small className={`actual-date-inline ${t.completedAt ? 'is-recorded' : ''}`}>{t.completedAt ? `实绩 ${t.completedAt}` : '实绩日待补'}</small>}</td>
                    <td><HealthBadge health={item.health} /></td>
                    <td><Pencil size={15} className="row-edit-icon" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!visible.length && <EmptyState title="没有符合条件的任务" description="放宽搜索或筛选条件，或者新增一条任务。" action={<Button onClick={() => setFilters(emptyFilters)}>清除筛选</Button>} />}
        <div className="table-foot">
          <span>共 {state.tasks.length} 条 · 承诺逾期 {insights.filter((i) => i.overdue > 0).length} 条 · 基线漂移 {insights.filter((i) => i.drift > 0).length} 条</span>
          <span>修改后立即写入本机浏览器，无需手动保存</span>
        </div>
      </section>

      {editing && (
        <TaskEditor
          initial={editing}
          isNew={isNew}
          stages={stages}
          owners={owners}
          existingIds={state.tasks.map((t) => t.id)}
          onClose={() => setEditing(null)}
          onSave={saveTask}
          onDelete={isNew ? undefined : deleteTask}
        />
      )}
    </div>
  );
}

interface TaskEditorProps {
  initial: Task;
  isNew: boolean;
  stages: string[];
  owners: string[];
  existingIds: string[];
  onClose: () => void;
  onSave: (task: Task, previousId?: string) => void;
  onDelete?: (task: Task) => void;
}

function TaskEditor({ initial, isNew, stages, owners, existingIds, onClose, onSave, onDelete }: TaskEditorProps) {
  const [draft, setDraft] = useState<Task>({ ...initial });
  const [error, setError] = useState('');
  const originalId = initial.id;
  const todayISO = formatISO(new Date());
  const set = <K extends keyof Task>(key: K, value: Task[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  const drift = draft.planEnd && draft.currentPromise && draft.currentPromise > draft.planEnd
    ? Math.round((new Date(draft.currentPromise).getTime() - new Date(draft.planEnd).getTime()) / 86400000)
    : 0;

  function submit() {
    const id = draft.id.trim();
    const name = draft.name.trim();
    if (!id) { setError('任务编号不能为空'); return; }
    if (!name) { setError('任务名称不能为空'); return; }
    if (existingIds.some((x) => x === id && x !== originalId)) { setError(`任务编号 ${id} 已存在，请换一个`); return; }
    const completedAt = draft.completedAt.trim();
    if (completedAt && draft.status !== '已完成') { setError('只有状态为「已完成」的任务才能填写实际完成日'); return; }
    if (completedAt && completedAt > todayISO) { setError('实际完成日不能晚于今天，请核对日期'); return; }
    const trim = (v: string) => v.trim();
    onSave({
      ...draft,
      id,
      stage: trim(draft.stage),
      name,
      deliverable: trim(draft.deliverable),
      dependency: trim(draft.dependency),
      owner: trim(draft.owner),
      priority: draft.priority || 'T1',
      milestone: trim(draft.milestone),
      taskType: draft.taskType || '计划内',
      delayReason: trim(draft.delayReason),
      blocker: trim(draft.blocker),
      note: trim(draft.note),
      status: draft.status || '未开始',
      completedAt,
      progress: draft.progress === null ? null : Math.max(0, Math.min(1, draft.progress)),
      startWeek: draft.startWeek !== null && Number.isFinite(draft.startWeek) ? Math.max(0, Math.round(draft.startWeek)) : null,
      endWeek: draft.endWeek !== null && Number.isFinite(draft.endWeek) ? Math.max(0, Math.round(draft.endWeek)) : null,
    }, isNew ? undefined : originalId);
  }

  return (
    <Modal
      open
      size="drawer"
      eyebrow={isNew ? 'NEW TASK' : `${initial.stage || '任务'} · ${initial.id}`}
      title={isNew ? '新增任务' : '编辑任务'}
      onClose={onClose}
      footer={<>
        {onDelete && <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => onDelete(draft)}>删除任务</Button>}
        <span className="spacer" />
        <Button onClick={onClose}>取消</Button>
        <Button variant="primary" icon={<Check size={16} />} onClick={submit}>{isNew ? '创建任务' : '保存修改'}</Button>
      </>}
    >
      {error && <div className="form-error">{error}</div>}
      {drift > 0 && (
        <div className="callout callout-amber">
          <div><strong>基线漂移 {drift} 天</strong><p>当前承诺比冻结基线晚 {drift} 天。若变更已获正式批准，可把当前承诺固化为新基线。</p></div>
          <Button size="sm" onClick={() => set('planEnd', draft.currentPromise)}>接受为新基线</Button>
        </div>
      )}
      {!isNew && (
        <div className="editor-kpis">
          <div><span>计划完成（冻结基线）</span><b>{initial.planEnd || '未排期'}</b></div>
          <div><span>当前承诺</span><b>{initial.currentPromise || '—'}</b></div>
          <div><span>基线漂移</span><b>{drift} 天</b></div>
          <div><span>完成率</span><b>{Math.round((draft.progress ?? 0) * 100)}%</b></div>
        </div>
      )}
      <FormSection title="基本信息" hint="编号可修改，但必须保持唯一">
        <FormField label="任务编号" required><input id="task-id" value={draft.id} onChange={(e) => set('id', e.target.value)} placeholder="如 DEMO-01" /></FormField>
        <FormField label="任务名称" required><input id="task-name" value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="一句话说清交付内容" /></FormField>
        <FormField label="阶段"><input list="task-stages" value={draft.stage} onChange={(e) => set('stage', e.target.value)} placeholder="如 03 开发与集成" /><datalist id="task-stages">{stages.map((s) => <option key={s} value={s} />)}</datalist></FormField>
        <FormField label="任务类型"><select value={draft.taskType} onChange={(e) => set('taskType', e.target.value)}>{TASK_TYPES.map((v) => <option key={v}>{v}</option>)}</select></FormField>
        <FormField label="负责人"><input id="task-owner" list="task-owners" value={draft.owner} onChange={(e) => set('owner', e.target.value)} placeholder="输入或选择负责人" /><datalist id="task-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist></FormField>
        <FormField label="优先级"><select value={draft.priority} onChange={(e) => set('priority', e.target.value)}>{TASK_PRIORITIES.map((v) => <option key={v}>{v}</option>)}</select></FormField>
        <FormField label="里程碑"><input id="task-milestone" value={draft.milestone} onChange={(e) => set('milestone', e.target.value)} placeholder="如 M1，留空表示无" /></FormField>
        <FormField label="前置依赖"><input value={draft.dependency} onChange={(e) => set('dependency', e.target.value)} placeholder="如 DEMO-01，多个用 / 分隔" /></FormField>
      </FormSection>
      <FormSection title="排期与进度" hint="基线冻结；改期请通过当前承诺并记录原因">
        <FormField label="开始周"><input type="number" min={0} max={60} value={draft.startWeek ?? ''} onChange={(e) => set('startWeek', e.target.value === '' ? null : Number(e.target.value))} /></FormField>
        <FormField label="完成周"><input type="number" min={0} max={60} value={draft.endWeek ?? ''} onChange={(e) => set('endWeek', e.target.value === '' ? null : Number(e.target.value))} /></FormField>
        <FormField label="计划开始（基线）"><input type="date" value={draft.planStart} onChange={(e) => set('planStart', e.target.value)} /></FormField>
        <FormField label="计划完成（基线）"><input type="date" value={draft.planEnd} onChange={(e) => set('planEnd', e.target.value)} /></FormField>
        <FormField label="当前承诺完成日"><input id="task-promise" type="date" value={draft.currentPromise} onChange={(e) => set('currentPromise', e.target.value)} /></FormField>
        <FormField label="状态"><select id="task-status" value={draft.status} onChange={(e) => set('status', e.target.value)}>{TASK_STATUSES.map((v) => <option key={v}>{v}</option>)}</select></FormField>
        <FormField label="实际完成日期" hint={draft.status === '已完成' ? '只登记真正做完的日期；补录后才会进入实绩时间轴' : '状态改为「已完成」后再填写；不会用计划日期自动代替'}><input id="task-completed-at" type="date" value={draft.completedAt} max={todayISO} disabled={draft.status !== '已完成'} onChange={(e) => set('completedAt', e.target.value)} /></FormField>
        <FormField label="完成率（0–100%）" hint="留空表示尚未填报"><div className="input-suffix"><input id="task-progress" type="number" min={0} max={100} step={5} value={draft.progress === null ? '' : Math.round(draft.progress * 100)} onChange={(e) => set('progress', e.target.value === '' ? null : Number(e.target.value) / 100)} /><span>%</span></div></FormField>
      </FormSection>
      <FormSection title="说明与卡点">
        <FormField label="工作内容 / 交付物" wide><textarea rows={2} value={draft.deliverable} onChange={(e) => set('deliverable', e.target.value)} placeholder="这条任务具体要交付什么" /></FormField>
        <FormField label="阻塞 / 风险" wide><textarea rows={2} value={draft.blocker} onChange={(e) => set('blocker', e.target.value)} placeholder="当前卡点，没有就留空" /></FormField>
        <FormField label="延期原因"><input value={draft.delayReason} onChange={(e) => set('delayReason', e.target.value)} placeholder="如：插单挤占 / 依赖未就绪" /></FormField>
        <FormField label="备注"><input value={draft.note} onChange={(e) => set('note', e.target.value)} placeholder="补充说明" /></FormField>
      </FormSection>
    </Modal>
  );
}

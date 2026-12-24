import { useMemo, useState } from 'react';
import { ArrowRight, Check, Clock3, Pencil, Plus, Scale, Trash2, TrendingUp } from 'lucide-react';
import { Badge } from '../components/badges';
import { Button, FormField, FormSection, Modal, PageIntro } from '../components/ui';
import { formatISO } from '../domain/dates';
import { INSERT_DECISIONS, type InsertTask } from '../domain/model';
import { scoreInserts } from '../domain/derive';
import { useWorkbench } from '../store/WorkbenchContext';

function nextInsertId(items: InsertTask[]): string {
  const ids = new Set(items.map((x) => x.id));
  for (let i = 1; i < 1000; i += 1) {
    const id = `X${String(i).padStart(2, '0')}`;
    if (!ids.has(id)) return id;
  }
  return `X${Date.now()}`;
}

function blankInsert(items: InsertTask[]): InsertTask {
  return {
    id: nextInsertId(items), registeredDate: formatISO(new Date()), source: '', item: '',
    value: 3, urgency: 2, effortDays: 2, displacedTask: '', approver: '', decision: '待评估', tableId: '', conclusion: '',
  };
}

export function InsertsView() {
  const { state, dispatch, notify } = useWorkbench();
  const scored = useMemo(() => scoreInserts(state.inserts), [state.inserts]);
  const [editing, setEditing] = useState<InsertTask | null>(null);
  const [isNew, setIsNew] = useState(false);
  const totalDays = scored.reduce((sum, x) => sum + x.effortDays, 0);

  function updateScore(id: string, patch: Partial<Pick<InsertTask, 'value' | 'urgency' | 'effortDays'>>) {
    dispatch({ type: 'insert/score', id, patch });
  }

  function save(item: InsertTask, previousId?: string) {
    dispatch({ type: 'insert/upsert', item, previousId });
    setEditing(null);
    notify(previousId ? `已保存插单 ${item.id}` : `已登记插单 ${item.id}`);
  }

  function remove(item: InsertTask) {
    if (!window.confirm(`确认删除插单 ${item.id}「${item.item}」？删除前会自动备份快照。`)) return;
    dispatch({ type: 'insert/delete', id: item.id });
    setEditing(null);
    notify(`已删除插单 ${item.id}`, 'info');
  }

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="INTERRUPT PRIORITY QUEUE"
        title="插单池"
        description="现场临时任务先登记，再按价值、紧急度和成本算 WSJF 排优先级；拖动滑块会实时重排并自动保存。"
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => { setEditing(blankInsert(state.inserts)); setIsNew(true); }}>登记插单</Button>}
      />

      <div className="insight-strip">
        <div><span className="insight-icon teal"><Scale size={18} /></span><p><small>当前插单</small><strong>{state.inserts.length}<em> 条</em></strong></p></div>
        <div><span className="insight-icon amber"><Clock3 size={18} /></span><p><small>合计预估占用</small><strong>{totalDays}<em> 人天</em></strong></p></div>
        <div><span className="insight-icon blue"><TrendingUp size={18} /></span><p><small>最高优先级</small><strong>{scored[0]?.id ?? '—'}<em>{scored[0] ? ` · WSJF ${scored[0].wsjf.toFixed(1)}` : ''}</em></strong></p></div>
        <p className="insight-note"><b>WSJF</b> = 价值分（1–5）× 紧急度（1–3）÷ 预估人天。分数越高，越应优先进入当前窗口。</p>
      </div>

      <div className="insert-grid">
        {scored.map((item) => (
          <article className="insert-card" key={item.id} data-testid={`insert-${item.id}`}>
            <header className="insert-head">
              <div className="insert-rank"><span>#{item.rank}</span><small>优先级</small></div>
              <div className="insert-title">
                <div className="meta-line"><Badge tone={item.decision === '已接' ? 'red' : item.decision === '已拒' ? 'slate' : 'amber'}>{item.decision || '待评估'}</Badge><span className="mono-id">{item.id}</span><span>{item.registeredDate || '未填日期'}</span><span>来自 {item.source || '未填来源'}</span></div>
                <h2>{item.item || '未命名插单'}</h2>
              </div>
              <div className="wsjf-score"><b>{item.wsjf.toFixed(1)}</b><small>WSJF 分数</small></div>
            </header>

            <div className="score-knobs">
              <label className="knob-row">
                <span><b>价值</b><small>1–5 分</small></span>
                <input aria-label={`${item.id} 价值分`} type="range" min={1} max={5} step={1} value={item.value} onChange={(e) => updateScore(item.id, { value: Number(e.target.value) })} />
                <output>{item.value}</output>
              </label>
              <label className="knob-row">
                <span><b>紧急度</b><small>1–3 档</small></span>
                <input aria-label={`${item.id} 紧急度`} type="range" min={1} max={3} step={1} value={item.urgency} onChange={(e) => updateScore(item.id, { urgency: Number(e.target.value) })} />
                <output>{item.urgency}</output>
              </label>
              <label className="knob-row">
                <span><b>预估人天</b><small>成本</small></span>
                <input aria-label={`${item.id} 预估人天`} type="range" min={0.5} max={30} step={0.5} value={Math.min(30, Math.max(0.5, item.effortDays))} onChange={(e) => updateScore(item.id, { effortDays: Number(e.target.value) })} />
                <output>{item.effortDays}</output>
              </label>
            </div>

            <div className="insert-detail-grid">
              <div><small>挤占计划任务</small><p>{item.displacedTask || '未指定'}</p></div>
              <div><small>批准人 / 落表</small><p>{item.approver || '未指定'} <span className="dot-sep">·</span> {item.tableId || '未落表'}</p></div>
            </div>
            <footer className="insert-foot">
              <p><span>结论</span>{item.conclusion || '暂无备注'}</p>
              <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => { setEditing({ ...item }); setIsNew(false); }}>编辑详情</Button>
            </footer>
          </article>
        ))}
      </div>
      {!scored.length && <div className="panel inline-empty">暂无插单，点击右上角「登记插单」开始记录。</div>}
      <p className="view-footnote">建议：接受插单时，把被挤占任务在任务台账中的「当前承诺」后移并填写延期原因，同时留存基线变更记录。</p>

      {editing && (
        <InsertEditor
          initial={editing}
          isNew={isNew}
          existingIds={state.inserts.map((x) => x.id)}
          onClose={() => setEditing(null)}
          onSave={save}
          onDelete={isNew ? undefined : remove}
        />
      )}
    </div>
  );
}

interface InsertEditorProps {
  initial: InsertTask;
  isNew: boolean;
  existingIds: string[];
  onClose: () => void;
  onSave: (item: InsertTask, previousId?: string) => void;
  onDelete?: (item: InsertTask) => void;
}

function InsertEditor({ initial, isNew, existingIds, onClose, onSave, onDelete }: InsertEditorProps) {
  const [draft, setDraft] = useState<InsertTask>({ ...initial });
  const [error, setError] = useState('');
  const set = <K extends keyof InsertTask>(key: K, value: InsertTask[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  const preview = draft.effortDays > 0 ? (draft.value * draft.urgency / draft.effortDays) : 0;

  function submit() {
    const id = draft.id.trim();
    if (!id) { setError('插单编号不能为空'); return; }
    if (existingIds.some((x) => x === id && x !== initial.id)) { setError(`插单编号 ${id} 已存在`); return; }
    if (!draft.item.trim()) { setError('事项描述不能为空'); return; }
    onSave({
      ...draft, id, item: draft.item.trim(), source: draft.source.trim(), registeredDate: draft.registeredDate.trim(),
      displacedTask: draft.displacedTask.trim(), approver: draft.approver.trim(), decision: draft.decision || '待评估',
      tableId: draft.tableId.trim(), conclusion: draft.conclusion.trim(),
      value: Math.max(1, Math.min(5, Number(draft.value) || 1)),
      urgency: Math.max(1, Math.min(3, Number(draft.urgency) || 1)),
      effortDays: Math.max(0.5, Number(draft.effortDays) || 1),
    }, isNew ? undefined : initial.id);
  }

  return (
    <Modal open size="lg" eyebrow="INTERRUPT REQUEST" title={isNew ? '登记插单' : `编辑插单 · ${initial.id}`} onClose={onClose}
      footer={<>
        {onDelete && <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => onDelete(draft)}>删除</Button>}
        <span className="spacer" />
        <Button onClick={onClose}>取消</Button>
        <Button variant="primary" icon={<Check size={16} />} onClick={submit}>保存</Button>
      </>}
    >
      {error && <div className="form-error">{error}</div>}
      <div className="score-preview"><span>当前 WSJF</span><b>{preview.toFixed(1)}</b><small>{draft.value} × {draft.urgency} ÷ {draft.effortDays} 人天</small></div>
      <FormSection title="插单信息">
        <FormField label="插单编号" required><input value={draft.id} onChange={(e) => set('id', e.target.value)} /></FormField>
        <FormField label="登记日期"><input type="date" value={draft.registeredDate} onChange={(e) => set('registeredDate', e.target.value)} /></FormField>
        <FormField label="来源"><input value={draft.source} onChange={(e) => set('source', e.target.value)} placeholder="如 客户 / 故障 / 检查" /></FormField>
        <FormField label="批准人"><input value={draft.approver} onChange={(e) => set('approver', e.target.value)} /></FormField>
        <FormField label="事项" required wide><textarea rows={2} value={draft.item} onChange={(e) => set('item', e.target.value)} placeholder="需要现场处理什么" /></FormField>
      </FormSection>
      <FormSection title="评分与决策">
        <FormField label="价值分（1–5）"><input type="number" min={1} max={5} step={1} value={draft.value} onChange={(e) => set('value', Number(e.target.value))} /></FormField>
        <FormField label="紧急度（1–3）"><input type="number" min={1} max={3} step={1} value={draft.urgency} onChange={(e) => set('urgency', Number(e.target.value))} /></FormField>
        <FormField label="预估人天"><input type="number" min={0.5} step={0.5} value={draft.effortDays} onChange={(e) => set('effortDays', Number(e.target.value))} /></FormField>
        <FormField label="决定"><select value={draft.decision} onChange={(e) => set('decision', e.target.value)}>{[...new Set([...INSERT_DECISIONS, draft.decision].filter(Boolean))].map((v) => <option key={v}>{v}</option>)}</select></FormField>
        <FormField label="挤占的计划任务"><input value={draft.displacedTask} onChange={(e) => set('displacedTask', e.target.value)} placeholder="如 DEMO-10" /></FormField>
        <FormField label="落表编号"><input value={draft.tableId} onChange={(e) => set('tableId', e.target.value)} placeholder="落到任务台账后的编号" /></FormField>
        <FormField label="结论 / 备注" wide><textarea rows={3} value={draft.conclusion} onChange={(e) => set('conclusion', e.target.value)} /></FormField>
      </FormSection>
    </Modal>
  );
}

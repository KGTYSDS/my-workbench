import { useMemo, useState } from 'react';
import { CalendarClock, Check, Copy, Download, MessageSquareText, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../components/badges';
import { Button, EmptyState, FormField, FormSection, Modal, PageIntro } from '../components/ui';
import { formatISO } from '../domain/dates';
import { pickRecommendedOption } from '../domain/derive';
import { serializeDecisions } from '../domain/markdown';
import { DECISION_STATUSES, type Decision, type DecisionStatus } from '../domain/model';
import { copyToClipboard, downloadText } from '../lib/download';
import { useWorkbench } from '../store/WorkbenchContext';

function nextDecisionId(decisions: Decision[]): string {
  const ids = new Set(decisions.map((d) => d.id));
  for (let i = 1; i < 1000; i += 1) {
    const id = `Y${String(i).padStart(2, '0')}`;
    if (!ids.has(id)) return id;
  }
  return `Y${Date.now()}`;
}

function blankDecision(decisions: Decision[]): Decision {
  return { id: nextDecisionId(decisions), item: '', reason: '', optionA: '', optionB: '', recommendation: '', deadline: formatISO(new Date()), status: '待答复', answer: '' };
}

export function DecisionsView() {
  const { state, dispatch, notify } = useWorkbench();
  const [editing, setEditing] = useState<Decision | null>(null);
  const [isNew, setIsNew] = useState(false);
  const ordered = useMemo(() => state.decisions.slice().sort((a, b) => {
    const weight = (s: string) => (s === '待答复' ? 0 : s === '已定' ? 1 : 2);
    return weight(a.status) - weight(b.status) || a.deadline.localeCompare(b.deadline);
  }), [state.decisions]);
  const openCount = state.decisions.filter((d) => d.status === '待答复').length;
  const closedCount = state.decisions.filter((d) => d.status === '已关闭').length;

  function save(decision: Decision, previousId?: string) {
    dispatch({ type: 'decision/upsert', decision, previousId });
    setEditing(null);
    notify(previousId ? `已保存待拍板事项 ${decision.id}` : `已新增待拍板事项 ${decision.id}`);
  }

  function remove(decision: Decision) {
    if (!window.confirm(`确认删除 ${decision.id}「${decision.item}」？删除前会自动备份快照。`)) return;
    dispatch({ type: 'decision/delete', id: decision.id });
    setEditing(null);
    notify(`已删除待拍板事项 ${decision.id}`, 'info');
  }

  async function copyPending() {
    const list = ordered.filter((d) => d.status === '待答复');
    const text = list.map((d) => `${d.id} ${d.item}｜截止 ${d.deadline}｜建议：${d.recommendation}${d.answer ? `｜结论：${d.answer}` : ''}`).join('\n');
    const ok = await copyToClipboard(text || '当前没有待答复事项');
    notify(ok ? '已复制待定清单' : '复制失败，请手动选择文本', ok ? 'success' : 'error');
  }

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="DECISION REQUESTS"
        title="待拍板"
        description="只放自己定不了、需要上级或客户点头的事。状态和答复实时保存到浏览器本机。"
        actions={<>
          <Button icon={<Copy size={16} />} onClick={copyPending}>复制待定清单</Button>
          <Button icon={<Download size={16} />} onClick={() => { downloadText('05_待拍板.md', serializeDecisions(state.decisions, formatISO(new Date()))); notify('已导出 05_待拍板.md'); }}>导出 Markdown</Button>
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => { setEditing(blankDecision(state.decisions)); setIsNew(true); }}>新增事项</Button>
        </>}
      />

      <div className="decision-summary">
        <div><span>全部事项</span><b>{state.decisions.length}</b></div>
        <div><span>待答复</span><b className="text-amber">{openCount}</b></div>
        <div><span>已关闭</span><b className="text-green">{closedCount}</b></div>
        <p><MessageSquareText size={16} />建议优先处理临近截止日的待答复事项；答复文本会自动持久化。</p>
      </div>

      <div className="decision-grid">
        {ordered.map((d) => {
          const rec = pickRecommendedOption(d);
          const closed = d.status === '已关闭';
          return (
            <article className={`decision-card ${closed ? 'is-closed' : ''}`} key={d.id} data-testid={`decision-${d.id}`}>
              <header className="decision-head">
                <div className="decision-id"><Badge tone={d.status === '待答复' ? 'amber' : d.status === '已定' ? 'blue' : 'green'} dot>{d.status}</Badge><span className="mono-id">{d.id}</span></div>
                <div className="segmented" role="group" aria-label={`${d.id} 状态`}>
                  {DECISION_STATUSES.map((status) => (
                    <button key={status} type="button" className={d.status === status ? 'is-active' : ''} data-testid={`decision-status-${d.id}-${status}`} onClick={() => { dispatch({ type: 'decision/status', id: d.id, status: status as DecisionStatus }); notify(`${d.id} 状态已更新为「${status}」`); }}>{status}</button>
                  ))}
                </div>
              </header>
              <h2>{d.item || '未命名事项'}</h2>
              <p className="decision-reason">{d.reason}</p>
              <div className="option-grid">
                <div className={`option-box ${rec === 'A' ? 'is-recommended' : ''}`}><span><b>A</b>{rec === 'A' && <em>建议倾向</em>}</span><p>{d.optionA || '未填写'}</p></div>
                <div className={`option-box ${rec === 'B' ? 'is-recommended' : ''}`}><span><b>B</b>{rec === 'B' && <em>建议倾向</em>}</span><p>{d.optionB || '未填写'}</p></div>
              </div>
              <div className="recommendation"><span>我的建议</span><b>{d.recommendation || '待补充'}</b></div>
              <div className="decision-meta"><span><CalendarClock size={14} />截止 {d.deadline || '待定'}</span><button type="button" onClick={() => { setEditing({ ...d }); setIsNew(false); }}><Pencil size={14} />编辑详情</button></div>
              <label className="answer-box">
                <span><MessageSquareText size={14} />答复 / 结论 <small>自动保存</small></span>
                <textarea data-testid={`decision-answer-${d.id}`} value={d.answer} placeholder="记下答复、结论或下一步安排…" onChange={(e) => dispatch({ type: 'decision/answer', id: d.id, answer: e.target.value })} />
              </label>
            </article>
          );
        })}
      </div>
      {!ordered.length && <EmptyState title="暂无待拍板事项" description="点击右上角「新增事项」登记第一件需要拍板的事情。" />}

      {editing && <DecisionEditor initial={editing} isNew={isNew} existingIds={state.decisions.map((d) => d.id)} onClose={() => setEditing(null)} onSave={save} onDelete={isNew ? undefined : remove} />}
    </div>
  );
}

interface DecisionEditorProps {
  initial: Decision;
  isNew: boolean;
  existingIds: string[];
  onClose: () => void;
  onSave: (decision: Decision, previousId?: string) => void;
  onDelete?: (decision: Decision) => void;
}

function DecisionEditor({ initial, isNew, existingIds, onClose, onSave, onDelete }: DecisionEditorProps) {
  const [draft, setDraft] = useState<Decision>({ ...initial });
  const [error, setError] = useState('');
  const set = <K extends keyof Decision>(key: K, value: Decision[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  function submit() {
    const id = draft.id.trim();
    if (!id) { setError('编号不能为空'); return; }
    if (existingIds.some((x) => x === id && x !== initial.id)) { setError(`编号 ${id} 已存在`); return; }
    if (!draft.item.trim()) { setError('事项说明不能为空'); return; }
    onSave({
      ...draft, id, item: draft.item.trim(), reason: draft.reason.trim(), optionA: draft.optionA.trim(), optionB: draft.optionB.trim(),
      recommendation: draft.recommendation.trim(), deadline: draft.deadline.trim(), answer: draft.answer.trim(), status: draft.status || '待答复',
    }, isNew ? undefined : initial.id);
  }
  return (
    <Modal open size="lg" eyebrow="DECISION REQUEST" title={isNew ? '新增待拍板事项' : `编辑事项 · ${initial.id}`} onClose={onClose}
      footer={<>
        {onDelete && <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => onDelete(draft)}>删除</Button>}
        <span className="spacer" /><Button onClick={onClose}>取消</Button><Button variant="primary" icon={<Check size={16} />} onClick={submit}>保存修改</Button>
      </>}
    >
      {error && <div className="form-error">{error}</div>}
      <FormSection title="决策事项">
        <FormField label="编号" required><input value={draft.id} onChange={(e) => set('id', e.target.value)} /></FormField>
        <FormField label="截止日"><input type="date" value={draft.deadline} onChange={(e) => set('deadline', e.target.value)} /></FormField>
        <FormField label="事项" required wide><input id="decision-item" value={draft.item} onChange={(e) => set('item', e.target.value)} placeholder="需要拍板的问题，一句话讲清" /></FormField>
        <FormField label="为什么要您定" wide><textarea rows={2} value={draft.reason} onChange={(e) => set('reason', e.target.value)} /></FormField>
      </FormSection>
      <FormSection title="备选方案">
        <FormField label="选项 A"><textarea rows={2} value={draft.optionA} onChange={(e) => set('optionA', e.target.value)} /></FormField>
        <FormField label="选项 B"><textarea rows={2} value={draft.optionB} onChange={(e) => set('optionB', e.target.value)} /></FormField>
        <FormField label="我的建议" wide><input value={draft.recommendation} onChange={(e) => set('recommendation', e.target.value)} /></FormField>
        <FormField label="状态"><select value={draft.status} onChange={(e) => set('status', e.target.value as DecisionStatus)}>{DECISION_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></FormField>
        <FormField label="答复 / 结论" wide><textarea rows={3} value={draft.answer} onChange={(e) => set('answer', e.target.value)} /></FormField>
      </FormSection>
    </Modal>
  );
}

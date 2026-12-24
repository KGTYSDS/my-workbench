import { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { RiskBadge, StatusBadge } from '../components/badges';
import { Button, EmptyState, FormField, FormSection, Modal, PageIntro } from '../components/ui';
import { sortRisks } from '../domain/derive';
import { formatISO } from '../domain/dates';
import { RISK_LEVELS, RISK_STATUSES, type Risk, type RiskLevel, type RiskStatus } from '../domain/model';
import { useWorkbench } from '../store/WorkbenchContext';

function nextRiskId(risks: Risk[]): string {
  const ids = new Set(risks.map((r) => r.id));
  for (let i = 1; i < 1000; i += 1) {
    const id = `R${String(i).padStart(2, '0')}`;
    if (!ids.has(id)) return id;
  }
  return `R${Date.now()}`;
}

function blankRisk(risks: Risk[]): Risk {
  return {
    id: nextRiskId(risks), foundDate: formatISO(new Date()), category: '', description: '', source: '', impact: '',
    level: '中', owner: '', response: '', targetClose: '', status: '待处理', reportFlag: false,
  };
}

export function RisksView() {
  const { state, dispatch, notify } = useWorkbench();
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Risk | null>(null);
  const [isNew, setIsNew] = useState(false);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortRisks(state.risks).filter((r) => {
      if (level && r.level !== level) return false;
      if (status && r.status !== status) return false;
      if (q && !`${r.id} ${r.description} ${r.category} ${r.owner} ${r.response}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [level, query, state.risks, status]);
  const open = state.risks.filter((r) => r.status !== '已关闭');
  const high = open.filter((r) => r.level === '高' || r.level === '中高').length;
  const flagged = open.filter((r) => r.reportFlag).length;

  function save(risk: Risk, previousId?: string) {
    dispatch({ type: 'risk/upsert', risk, previousId });
    setEditing(null);
    notify(previousId ? `已保存风险 ${risk.id}` : `已登记风险 ${risk.id}`);
  }

  function remove(risk: Risk) {
    if (!window.confirm(`确认删除 ${risk.id}「${risk.description.slice(0, 30)}」？删除前会自动备份快照。`)) return;
    dispatch({ type: 'risk/delete', id: risk.id });
    setEditing(null);
    notify(`已删除风险 ${risk.id}`, 'info');
  }

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="RISK REGISTER"
        title="风险台账"
        description="只把真正需要推动的事项留在桌面上：等级决定关注顺序，责任人、应对措施和关闭时间都必须明确。"
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => { setEditing(blankRisk(state.risks)); setIsNew(true); }}>新增风险</Button>}
      />

      <div className="mini-stats">
        <div><span className="stat-icon red"><ShieldAlert size={18} /></span><p><small>未关闭风险</small><strong>{open.length}<em> 条</em></strong></p></div>
        <div><span className="stat-icon amber"><ShieldAlert size={18} /></span><p><small>中高及以上</small><strong>{high}<em> 条</em></strong></p></div>
        <div><span className="stat-icon teal"><Check size={18} /></span><p><small>进入周报</small><strong>{flagged}<em> 条</em></strong></p></div>
        <div className="stat-note">进周报 =「是」的风险才会进入草稿第三段；周报只报正在推动的事项，不做全量倾倒。</div>
      </div>

      <section className="panel data-panel">
        <div className="filter-bar">
          <div className="search-box"><Search size={16} /><input aria-label="搜索风险" placeholder="搜编号、描述、类别、责任人…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <select aria-label="按风险等级筛选" value={level} onChange={(e) => setLevel(e.target.value)}><option value="">全部等级</option>{RISK_LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
          <select aria-label="按风险状态筛选" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">全部状态</option>{RISK_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <span className="result-count">显示 {visible.length} / {state.risks.length}</span>
        </div>
        <div className="table-scroll">
          <table className="data-table risk-table">
            <thead><tr><th>编号</th><th>类别</th><th>风险 / 问题与应对措施</th><th>责任人</th><th>等级</th><th>计划关闭</th><th>状态</th><th aria-label="编辑" /></tr></thead>
            <tbody>
              {visible.map((risk) => (
                <tr key={risk.id} tabIndex={0} onClick={() => { setEditing({ ...risk }); setIsNew(false); }} onKeyDown={(e) => { if (e.key === 'Enter') { setEditing({ ...risk }); setIsNew(false); } }}>
                  <td><span className="mono-id">{risk.id}</span></td>
                  <td><span className="category-chip">{risk.category || '未分类'}</span></td>
                  <td className="risk-main-cell"><strong>{risk.description}</strong><div><span>应对</span>{risk.response || '待补充应对措施'}</div></td>
                  <td>{risk.owner || '待定'}</td>
                  <td><RiskBadge level={risk.level} /></td>
                  <td className="mono-cell">{risk.targetClose || '待定'}</td>
                  <td><StatusBadge status={risk.status} /></td>
                  <td><Pencil size={15} className="row-edit-icon" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && <EmptyState title="没有匹配的风险" description="尝试更换搜索关键词或筛选条件。" />}
        <div className="table-foot"><span>高 → 中高 → 中 → 低排序，已关闭事项自动靠后</span><span>点击行即可编辑</span></div>
      </section>

      {editing && <RiskEditor initial={editing} isNew={isNew} existingIds={state.risks.map((r) => r.id)} onClose={() => setEditing(null)} onSave={save} onDelete={isNew ? undefined : remove} />}
    </div>
  );
}

interface RiskEditorProps {
  initial: Risk;
  isNew: boolean;
  existingIds: string[];
  onClose: () => void;
  onSave: (risk: Risk, previousId?: string) => void;
  onDelete?: (risk: Risk) => void;
}

function RiskEditor({ initial, isNew, existingIds, onClose, onSave, onDelete }: RiskEditorProps) {
  const [draft, setDraft] = useState<Risk>({ ...initial });
  const [error, setError] = useState('');
  const set = <K extends keyof Risk>(key: K, value: Risk[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  function submit() {
    const id = draft.id.trim();
    if (!id) { setError('风险编号不能为空'); return; }
    if (existingIds.some((x) => x === id && x !== initial.id)) { setError(`风险编号 ${id} 已存在`); return; }
    if (!draft.description.trim()) { setError('风险/问题描述不能为空'); return; }
    onSave({
      ...draft, id, description: draft.description.trim(), category: draft.category.trim(), source: draft.source.trim(), impact: draft.impact.trim(),
      owner: draft.owner.trim(), response: draft.response.trim(), targetClose: draft.targetClose.trim(), foundDate: draft.foundDate.trim(), status: draft.status || '待处理', level: draft.level || '中',
    }, isNew ? undefined : initial.id);
  }
  return (
    <Modal open size="lg" eyebrow="RISK ITEM" title={isNew ? '新增风险' : `${initial.id} · 编辑风险`} onClose={onClose}
      footer={<>
        {onDelete && <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => onDelete(draft)}>删除</Button>}
        <span className="spacer" /><Button onClick={onClose}>取消</Button><Button variant="primary" icon={<Check size={16} />} onClick={submit}>保存修改</Button>
      </>}
    >
      {error && <div className="form-error">{error}</div>}
      <FormSection title="风险描述">
        <FormField label="编号" required><input id="risk-id" value={draft.id} onChange={(e) => set('id', e.target.value)} /></FormField>
        <FormField label="发现日期"><input type="date" value={draft.foundDate} onChange={(e) => set('foundDate', e.target.value)} /></FormField>
        <FormField label="类别"><input value={draft.category} onChange={(e) => set('category', e.target.value)} placeholder="如 技术/兼容 / 外部依赖" /></FormField>
        <FormField label="来源"><input value={draft.source} onChange={(e) => set('source', e.target.value)} placeholder="如 阶段验收评审" /></FormField>
        <FormField label="风险 / 问题描述" required wide><textarea id="risk-description" rows={3} value={draft.description} onChange={(e) => set('description', e.target.value)} /></FormField>
        <FormField label="对上线 / 验收的影响" wide><textarea rows={2} value={draft.impact} onChange={(e) => set('impact', e.target.value)} /></FormField>
      </FormSection>
      <FormSection title="责任与应对">
        <FormField label="等级"><select value={draft.level} onChange={(e) => set('level', e.target.value as RiskLevel)}>{RISK_LEVELS.map((l) => <option key={l}>{l}</option>)}</select></FormField>
        <FormField label="责任人"><input value={draft.owner} onChange={(e) => set('owner', e.target.value)} /></FormField>
        <FormField label="计划关闭"><input type="date" value={draft.targetClose} onChange={(e) => set('targetClose', e.target.value)} /></FormField>
        <FormField label="状态"><select id="risk-status" value={draft.status} onChange={(e) => set('status', e.target.value as RiskStatus)}>{RISK_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></FormField>
        <FormField label="应对措施" wide><textarea id="risk-response" rows={3} value={draft.response} onChange={(e) => set('response', e.target.value)} /></FormField>
        <label className="check-field field-wide"><input type="checkbox" checked={draft.reportFlag} onChange={(e) => set('reportFlag', e.target.checked)} /><span><b>进入周报风险段</b><small>只有勾选的风险才会被自动草稿取用</small></span></label>
      </FormSection>
    </Modal>
  );
}

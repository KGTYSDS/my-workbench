import { useMemo, useState } from 'react';
import { BadgeCheck, CalendarCheck, Check, ClipboardCheck, ClipboardPen, ListChecks, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Badge, StatusBadge } from '../components/badges';
import { Button, EmptyState, FormField, FormSection, Modal, PageIntro } from '../components/ui';
import { formatISO } from '../domain/dates';
import { MILESTONE_OUTCOMES, type Milestone } from '../domain/model';
import { useWorkbench } from '../store/WorkbenchContext';

function nextMilestoneId(milestones: Milestone[]): string {
  const ids = new Set(milestones.map((m) => m.id));
  for (let i = 1; i < 1000; i += 1) {
    const id = `M${i}`;
    if (!ids.has(id)) return id;
  }
  return `M${Date.now()}`;
}

function blankMilestone(milestones: Milestone[]): Milestone {
  return {
    id: nextMilestoneId(milestones), name: '', relatedTasks: '', sowClause: '', planWeek: null, planDate: '',
    acceptanceMethod: '', acceptance: '', deliverables: '', acceptor: '', achievement: '未达成',
    actualDate: '', evidence: '', remarks: '',
  };
}

export function MilestonesView() {
  const { state, dispatch, notify } = useWorkbench();
  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState('');
  const [editing, setEditing] = useState<Milestone | null>(null);
  const [isNew, setIsNew] = useState(false);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.milestones.filter((m) => {
      if (outcome === '__missing_sow__' && m.sowClause.trim()) return false;
      if (outcome && outcome !== '__missing_sow__' && (m.achievement || '未达成') !== outcome) return false;
      if (q && !`${m.id} ${m.name} ${m.sowClause} ${m.relatedTasks} ${m.acceptor} ${m.acceptance} ${m.deliverables} ${m.acceptanceMethod} ${m.evidence} ${m.remarks}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [outcome, query, state.milestones]);

  const achieved = state.milestones.filter((m) => m.achievement === '已达成').length;
  const pending = state.milestones.length - achieved;
  const sowLinked = state.milestones.filter((m) => m.sowClause.trim()).length;
  const evidenced = state.milestones.filter((m) => m.evidence.trim()).length;

  function save(milestone: Milestone, previousId?: string) {
    dispatch({ type: 'milestone/upsert', milestone, previousId });
    setEditing(null);
    notify(previousId ? `已保存验收节点 ${milestone.id}` : `已新增验收节点 ${milestone.id}`);
  }

  function remove(milestone: Milestone) {
    if (!window.confirm(`确认删除验收节点 ${milestone.id}「${milestone.name}」？该操作不可撤销，可先在「数据与口径」保存快照。`)) return;
    dispatch({ type: 'milestone/delete', id: milestone.id });
    setEditing(null);
    notify(`已删除验收节点 ${milestone.id}`, 'info');
  }

  function openCreate() {
    setEditing(blankMilestone(state.milestones));
    setIsNew(true);
  }

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="ACCEPTANCE MILESTONES"
        title="里程碑验收"
        description="按合同 / SOW 的验收节点推进：把验收条款、方式、标准、交付物、验收人和实际达成证据维护清楚，让每个里程碑都有据可验。"
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>新增验收节点</Button>}
      />

      <div className="mini-stats acceptance-stats">
        <div><span className="stat-icon teal"><ClipboardCheck size={18} /></span><p><small>验收节点</small><strong>{state.milestones.length}<em> 个</em></strong></p></div>
        <div><span className="stat-icon teal"><BadgeCheck size={18} /></span><p><small>已达成</small><strong>{achieved}<em> / {state.milestones.length}</em></strong></p></div>
        <div><span className="stat-icon amber"><CalendarCheck size={18} /></span><p><small>待完成 / 待验收</small><strong>{pending}<em> 个</em></strong></p></div>
        <div><span className="stat-icon amber"><ClipboardPen size={18} /></span><p><small>验收证据已登记</small><strong>{evidenced}<em> / {state.milestones.length}</em></strong></p></div>
        <div className="stat-note">SOW 条款已关联 {sowLinked} / {state.milestones.length}。每个节点都可点击「编辑验收」修改；条款编号与验收口径请以合同 / SOW 原文为准。</div>
      </div>

      <section className="panel data-panel acceptance-panel">
        <div className="filter-bar">
          <div className="search-box"><Search size={15} /><input aria-label="搜索里程碑" placeholder="搜节点、名称、SOW条款、交付物、验收人…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <select aria-label="按达成状态筛选" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="">全部达成状态</option>
            {MILESTONE_OUTCOMES.map((s) => <option key={s} value={s}>{s}</option>)}
            <option value="__missing_sow__">SOW 条款待关联</option>
          </select>
          <span className="result-count">显示 {visible.length} / {state.milestones.length}</span>
        </div>

        <div className="acceptance-list">
          {visible.map((m) => {
            const isAchieved = m.achievement === '已达成';
            const clause = m.sowClause.trim();
            const sowLabel = clause ? (/^(sow\b|合同|附件)/i.test(clause) ? clause : `SOW ${clause}`) : 'SOW 条款待关联';
            return (
              <article className={`acceptance-card ${isAchieved ? 'is-achieved' : ''}`} key={m.id} data-testid={`milestone-${m.id}`}>
                <header className="acceptance-head">
                  <div className="acceptance-title">
                    <span className="milestone-id">{m.id}</span>
                    <div>
                      <h3>{m.name || '未命名验收节点'}</h3>
                      <p>{m.relatedTasks ? `关联任务 ${m.relatedTasks}` : '尚未关联任务'} · 验收人 {m.acceptor || '待指定'}</p>
                    </div>
                  </div>
                  <div className="acceptance-actions">
                    <StatusBadge status={m.achievement || '未判定'} />
                    <Button size="sm" icon={<Pencil size={14} />} data-testid={`edit-milestone-${m.id}`} onClick={() => { setEditing({ ...m }); setIsNew(false); }}>编辑验收</Button>
                  </div>
                </header>

                <div className="acceptance-meta-row">
                  <Badge tone={clause ? 'violet' : 'amber'}><ClipboardPen size={12} /> {sowLabel}</Badge>
                  <span><CalendarCheck size={14} /> 基线计划 {m.planDate || '待定'}{m.planWeek !== null ? ` · W${m.planWeek}` : ''}</span>
                  <span className={m.actualDate ? 'is-recorded' : 'is-missing'}><BadgeCheck size={14} /> 实际达成 {m.actualDate || '待登记'}</span>
                  {isAchieved && !m.evidence.trim() && <span className="acceptance-gap">已达成但验收证据待补</span>}
                </div>

                <div className="acceptance-info-grid">
                  <div><span><ClipboardPen size={13} />验收方式</span><p>{m.acceptanceMethod || '待补充验收动作，例如评审、抽检、演示或联调'}</p></div>
                  <div><span><ListChecks size={13} />验收标准</span><p>{m.acceptance || '待补充验收标准'}</p></div>
                  <div><span><ClipboardCheck size={13} />验收交付物</span><p>{m.deliverables || '待补充需提交、签认的交付物与证据材料'}</p></div>
                  <div className={m.evidence.trim() ? 'evidence-cell has-evidence' : 'evidence-cell'}><span><BadgeCheck size={13} />验收证据 / 结论</span><p>{m.evidence || '尚未登记验收证据、会议纪要或验收结论'}</p></div>
                </div>
                {m.remarks && <footer className="acceptance-foot"><b>口径 / 备注</b><span>{m.remarks}</span></footer>}
              </article>
            );
          })}
        </div>
        {!visible.length && <EmptyState title={state.milestones.length ? '没有匹配的验收节点' : '还没有验收节点'} description={state.milestones.length ? '尝试更换搜索关键词或筛选条件。' : '点击右上角「新增验收节点」，按合同 / SOW 建立第一个里程碑验收节点。'} />}
        <div className="table-foot"><span>验收状态与证据随自动保存写入浏览器本机；也可在「数据与口径」写回 Markdown</span><span>点击「编辑验收」维护任何节点</span></div>
      </section>

      <p className="view-footnote">说明：验收方式与交付物为基于既有验收标准整理的初始建议，不代表合同原文。SOW 条款编号、验收动作与证据请在取得合同 / SOW 及验收记录后逐项核对补充。</p>

      {editing && (
        <MilestoneEditor
          initial={editing}
          isNew={isNew}
          existingIds={state.milestones.map((m) => m.id)}
          onClose={() => setEditing(null)}
          onSave={save}
          onDelete={isNew ? undefined : remove}
        />
      )}
    </div>
  );
}

interface MilestoneEditorProps {
  initial: Milestone;
  isNew: boolean;
  existingIds: string[];
  onClose: () => void;
  onSave: (milestone: Milestone, previousId?: string) => void;
  onDelete?: (milestone: Milestone) => void;
}

function MilestoneEditor({ initial, isNew, existingIds, onClose, onSave, onDelete }: MilestoneEditorProps) {
  const [draft, setDraft] = useState<Milestone>({ ...initial });
  const [error, setError] = useState('');
  const set = <K extends keyof Milestone>(key: K, value: Milestone[K]) => setDraft((prev) => ({ ...prev, [key]: value }));

  function submit() {
    const id = draft.id.trim();
    const name = draft.name.trim();
    if (!id) { setError('里程碑编号不能为空'); return; }
    if (existingIds.some((x) => x === id && x !== initial.id)) { setError(`里程碑编号 ${id} 已存在`); return; }
    if (!name) { setError('里程碑名称不能为空'); return; }
    if (draft.planWeek !== null && (!Number.isInteger(draft.planWeek) || draft.planWeek < 0)) { setError('计划周应为不小于 0 的整数（例如 W1 填 1）'); return; }
    if (draft.achievement === '已达成' && !draft.actualDate) { setError('达成判定为「已达成」时，请登记实际达成日期'); return; }
    if (draft.achievement === '已达成' && !draft.acceptor.trim()) { setError('达成判定为「已达成」时，请填写验收人 / 责任验收人'); return; }
    if (draft.achievement !== '已达成' && draft.actualDate) { setError('只有「已达成」节点可以登记实际达成日期；请先调整达成判定'); return; }
    onSave({
      id, name,
      relatedTasks: draft.relatedTasks.trim(), sowClause: draft.sowClause.trim(), planWeek: draft.planWeek, planDate: draft.planDate.trim(),
      acceptanceMethod: draft.acceptanceMethod.trim(), acceptance: draft.acceptance.trim(), deliverables: draft.deliverables.trim(),
      acceptor: draft.acceptor.trim(), achievement: draft.achievement || '未达成', actualDate: draft.actualDate.trim(),
      evidence: draft.evidence.trim(), remarks: draft.remarks.trim(),
    }, isNew ? undefined : initial.id);
  }

  return (
    <Modal open size="xl" eyebrow="ACCEPTANCE NODE" title={isNew ? '新增里程碑验收节点' : `${initial.id} · 编辑里程碑验收`} onClose={onClose}
      footer={<>
        {onDelete && <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => onDelete(draft)}>删除节点</Button>}
        <span className="spacer" /><Button onClick={onClose}>取消</Button><Button variant="primary" icon={<Check size={16} />} data-testid="save-milestone" onClick={submit}>{isNew ? '保存节点' : '保存修改'}</Button>
      </>}
    >
      {error && <div className="form-error">{error}</div>}
      <FormSection title="节点与合同 / SOW 对应" hint="SOW 条款请按合同原文填写，例如 3.2.1 / 附件一验收项 2">
        <FormField label="里程碑编号" required><input id="milestone-id" value={draft.id} onChange={(e) => set('id', e.target.value)} /></FormField>
        <FormField label="达成判定" required>
          <select id="milestone-achievement" value={draft.achievement} onChange={(e) => setDraft((prev) => ({ ...prev, achievement: e.target.value, actualDate: e.target.value === '已达成' ? prev.actualDate : '' }))}>
            {MILESTONE_OUTCOMES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </FormField>
        <FormField label="里程碑名称" required wide><input id="milestone-name" value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="例如 核心功能开发完成" /></FormField>
        <FormField label="SOW / 合同验收条款" hint="没有条款编号时也可填写验收事项位置，待核对原文后再补编号"><input id="milestone-sow" value={draft.sowClause} onChange={(e) => set('sowClause', e.target.value)} placeholder="例如 SOW 3.2.1 或 初验验收项 4" /></FormField>
        <FormField label="关联任务"><input value={draft.relatedTasks} onChange={(e) => set('relatedTasks', e.target.value)} placeholder="例如 DEMO-11（多个用 / 分隔）" /></FormField>
        <FormField label="计划周（基线）"><div className="input-suffix"><input id="milestone-week" type="number" min={0} step={1} value={draft.planWeek ?? ''} onChange={(e) => set('planWeek', e.target.value === '' ? null : Number(e.target.value))} placeholder="如 4" /><span>W</span></div></FormField>
        <FormField label="基线计划日期"><input id="milestone-plan-date" type="date" value={draft.planDate} onChange={(e) => set('planDate', e.target.value)} /></FormField>
        <FormField label="验收方式 / 验收动作" wide hint="写清怎么验、谁来做、在哪个环节签认，例如「现场核查 + 部署结果确认」「抽样验证 + 客户验收演示」"><textarea id="milestone-method" rows={2} value={draft.acceptanceMethod} onChange={(e) => set('acceptanceMethod', e.target.value)} placeholder="例如 文档评审 + 清单确认" /></FormField>
      </FormSection>

      <FormSection title="验收口径与交付物" hint="把「验什么、交什么」写清楚，便于准备验收材料">
        <FormField label="验收标准" wide><textarea id="milestone-acceptance" rows={3} value={draft.acceptance} onChange={(e) => set('acceptance', e.target.value)} placeholder="满足哪些条件才算通过验收" /></FormField>
        <FormField label="验收交付物 / 证据材料" wide hint="如验收报告、测试记录、平台截图、签字确认单、会议纪要"><textarea id="milestone-deliverables" rows={3} value={draft.deliverables} onChange={(e) => set('deliverables', e.target.value)} placeholder="逐项列出需提交或现场展示的交付物" /></FormField>
        <FormField label="验收人 / 责任验收人" required><input id="milestone-acceptor" value={draft.acceptor} onChange={(e) => set('acceptor', e.target.value)} placeholder="姓名或角色；多个用 / 分隔" /></FormField>
        <FormField label="实际达成日期"><input id="milestone-actual-date" type="date" value={draft.actualDate} onChange={(e) => set('actualDate', e.target.value)} /></FormField>
      </FormSection>

      <FormSection title="验收结果归档" hint="未通过的记录也可留痕，后续按验收意见整改">
        <FormField label="验收证据 / 结论" wide hint="记录验收结论、证据位置（文档名 / 共享目录）、遗留意见或未通过原因"><textarea id="milestone-evidence" rows={4} value={draft.evidence} onChange={(e) => set('evidence', e.target.value)} placeholder="例如：2026-01-15 客户会议评审通过；证据《阶段验收纪要》V1.0，签认人…" /></FormField>
        <FormField label="口径 / 备注" wide><textarea id="milestone-remarks" rows={2} value={draft.remarks} onChange={(e) => set('remarks', e.target.value)} placeholder="口径差异、待确认事项、依赖条件等" /></FormField>
      </FormSection>
    </Modal>
  );
}

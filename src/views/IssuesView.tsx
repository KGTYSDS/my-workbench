import { useMemo, useState } from 'react';
import { CheckCircle2, CircleAlert, Clock3, History, MessageCirclePlus, MessageSquareWarning, Pencil, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { Badge, SeverityBadge, StatusBadge } from '../components/badges';
import { Button, EmptyState, FormField, FormSection, Modal, PageIntro } from '../components/ui';
import { formatISO, formatProgressStamp } from '../domain/dates';
import { deriveIssues, isIssueClosed, nextIssueId } from '../domain/derive';
import { ISSUE_CATEGORIES, ISSUE_SEVERITIES, ISSUE_STATUSES, type IssueRecord, type IssueSeverity, type IssueStatus } from '../domain/model';
import { useWorkbench } from '../store/WorkbenchContext';

function blankIssue(issues: IssueRecord[], today: string): IssueRecord {
  return {
    id: nextIssueId(issues), registeredDate: today, title: '', category: '实施问题', severity: '中', stage: '',
    source: '', relatedTask: '', relatedMilestone: '', impact: '', owner: '', status: '待处理', dueDate: '',
    rootCause: '', solution: '', progress: '', resolvedDate: '', verification: '',
  };
}

/** 把带时间戳的过程记录按条拆开；缩进的续行归属上一条。 */
function progressEntries(progress: string): string[] {
  const entries: string[] = [];
  for (const raw of progress.split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    if (!entries.length || /^\[\d{4}-\d{2}-\d{2}/.test(line.trimStart())) entries.push(line.trimStart());
    else entries[entries.length - 1] += `\n${line.trim()}`;
  }
  return entries;
}

function appendProgress(existing: string, text: string): string {
  const content = text.trim();
  if (!content) return existing;
  const stamp = formatProgressStamp();
  const body = content.split(/\r?\n/).filter((line) => line.trim()).map((line, index) => index === 0 ? line.trim() : `    ${line.trim()}`).join('\n');
  const entry = `[${stamp}] ${body}`;
  return existing.trim() ? `${existing.trimEnd()}\n${entry}` : entry;
}

export function IssuesView() {
  const { state, dispatch, notify } = useWorkbench();
  const today = formatISO(new Date());
  const [query, setQuery] = useState('');
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [editing, setEditing] = useState<IssueRecord | null>(null);
  const [isNew, setIsNew] = useState(false);

  const derived = useMemo(() => deriveIssues(state.issues), [state.issues]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return derived.filter(({ issue, closed, overdue }) => {
      if (severity && issue.severity !== severity) return false;
      if (status && issue.status !== status) return false;
      if (onlyOverdue && (closed || !overdue)) return false;
      if (q) {
        const text = [issue.id, issue.title, issue.category, issue.stage, issue.source, issue.relatedTask, issue.relatedMilestone, issue.impact, issue.owner, issue.rootCause, issue.solution, issue.verification, issue.progress].join(' ').toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [derived, onlyOverdue, query, severity, status]);

  const open = derived.filter((d) => !d.closed).length;
  const closed = derived.length - open;
  const overdueOpen = derived.filter((d) => d.overdue && !d.closed).length;
  const highOpen = derived.filter((d) => !d.closed && d.issue.severity === '高').length;
  const verifying = derived.filter((d) => d.issue.status === '待验证').length;

  function save(issue: IssueRecord, previousId?: string) {
    dispatch({ type: 'issue/upsert', issue, previousId });
    setEditing(null);
    notify(previousId ? `已保存问题 ${issue.id}` : `已登记问题 ${issue.id}`);
  }

  function remove(issue: IssueRecord) {
    if (!window.confirm(`确认删除问题 ${issue.id}「${issue.title}」？该操作不可撤销，可先在「数据与口径」保存快照。`)) return;
    dispatch({ type: 'issue/delete', id: issue.id });
    setEditing(null);
    notify(`已删除问题 ${issue.id}`, 'info');
  }

  function openCreate() {
    setEditing(blankIssue(state.issues, today));
    setIsNew(true);
  }

  const hasFilter = Boolean(query.trim() || severity || status || onlyOverdue);
  function clearFilters() { setQuery(''); setSeverity(''); setStatus(''); setOnlyOverdue(false); }

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="ISSUE REGISTER"
        title="问题登记"
        description="把项目实施过程中的阻塞、缺陷、口径分歧和待验证事项统一登记，持续记录原因、措施与处理经过，跟踪到验证闭环。"
        actions={<Button variant="primary" icon={<Plus size={16} />} data-testid="new-issue" onClick={openCreate}>登记问题</Button>}
      />

      <div className="mini-stats issue-stats">
        <div><span className="stat-icon amber"><MessageSquareWarning size={18} /></span><p><small>未闭环问题</small><strong>{open}<em> 条</em></strong></p></div>
        <div><span className="stat-icon red"><ShieldAlert size={18} /></span><p><small>未闭环 · 高严重度</small><strong>{highOpen}<em> 条</em></strong></p></div>
        <div><span className="stat-icon red"><Clock3 size={18} /></span><p><small>已逾期未闭环</small><strong>{overdueOpen}<em> 条</em></strong></p></div>
        <div><span className="stat-icon teal"><CheckCircle2 size={18} /></span><p><small>已闭环 / 已解决</small><strong>{closed}<em> 条</em></strong></p></div>
        <div className="stat-note">共 {derived.length} 条问题；其中 {verifying} 条待验证。状态为「已解决 / 已关闭」才算闭环，关闭时须填写实际解决日期与验证结论。</div>
      </div>

      <section className="panel issue-filter-panel">
        <div className="filter-bar">
          <div className="search-box"><Search size={15} /><input aria-label="搜索问题" placeholder="搜编号、标题、阶段、责任人、原因、措施、处理记录…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <select aria-label="按严重度筛选" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="">全部严重度</option>
            {ISSUE_SEVERITIES.map((s) => <option key={s} value={s}>{s}严重度</option>)}
          </select>
          <select aria-label="按状态筛选" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            {ISSUE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <label className="check-chip"><input type="checkbox" checked={onlyOverdue} onChange={(e) => setOnlyOverdue(e.target.checked)} />只看逾期未闭环</label>
          <span className="result-count">显示 {visible.length} / {derived.length}</span>
        </div>
      </section>

      {visible.length > 0 && (
        <div className="issue-grid">
          {visible.map(({ issue, closed: isClosed, overdue, overdueDays, ageDays }) => {
            const logs = progressEntries(issue.progress);
            return (
              <article className={`issue-card ${isClosed ? 'is-closed' : ''} ${overdue && !isClosed ? 'is-overdue' : ''}`} key={issue.id} data-testid={`issue-${issue.id}`}>
                <header className="issue-head">
                  <div className="issue-title">
                    <span className={`issue-id severity-${issue.severity}`}>{issue.id}</span>
                    <div><h3>{issue.title || '未填写问题标题'}</h3><p>登记 {issue.registeredDate || '日期待补'} · 发现于 {issue.stage || '实施过程'}</p></div>
                  </div>
                  <div className="issue-actions">
                    <SeverityBadge severity={issue.severity} />
                    <StatusBadge status={issue.status} />
                    <Button size="sm" icon={<Pencil size={14} />} data-testid={`edit-issue-${issue.id}`} onClick={() => { setEditing({ ...issue }); setIsNew(false); }}>编辑 / 跟进</Button>
                  </div>
                </header>

                <div className="issue-meta-row">
                  <span><b>责任人</b>{issue.owner || '待指定'}</span>
                  <span><b>计划解决</b>{issue.dueDate || '待定'}{issue.dueDate && !isClosed && overdue ? <em className="overdue-text"> · 已逾期 {overdueDays} 天</em> : null}</span>
                  <span><b>已持续</b>{ageDays} 天</span>
                  <Badge tone="blue">{issue.category}</Badge>
                  {issue.relatedTask && <Badge tone="slate">任务 {issue.relatedTask}</Badge>}
                  {issue.relatedMilestone && <Badge tone="violet">里程碑 {issue.relatedMilestone}</Badge>}
                </div>

                {issue.impact && <p className="issue-description"><b>影响说明</b>{issue.impact}</p>}

                <div className="issue-detail-grid">
                  <div className={issue.rootCause.trim() ? '' : 'is-placeholder'}><span>原因分析</span><p>{issue.rootCause || '待分析根因并补充记录'}</p></div>
                  <div className={issue.solution.trim() ? '' : 'is-placeholder'}><span>解决措施</span><p>{issue.solution || '待制定处理措施与责任人计划'}</p></div>
                </div>

                <div className="issue-progress">
                  <div className="issue-section-label"><span><History size={14} />处理过程记录</span><small>{logs.length ? `${logs.length} 条` : '尚无记录'} · 发现来源：{issue.source || '待补'}</small></div>
                  {logs.length ? (
                    <ol className="issue-timeline">
                      {logs.map((text, index) => <li key={index}><span className="timeline-dot" /><p>{text}</p></li>)}
                    </ol>
                  ) : <p className="issue-empty">尚无处理过程记录。打开「编辑 / 跟进」追加现象变化、处理动作、验证结果或客户答复，让问题处理有迹可循。</p>}
                </div>

                {isClosed ? (
                  <div className="issue-closure"><CheckCircle2 size={18} /><div><small>验证结论 · {issue.resolvedDate || '关闭日期待补'}</small><p>{issue.verification || '未填写验证结论'}</p></div></div>
                ) : (
                  <div className={`issue-foot ${overdue ? 'is-late' : ''}`}>
                    <span>{overdue ? <><CircleAlert size={14} />已超计划解决日，请更新进展或调整计划</> : <><Clock3 size={14} />跟进中，等待处理结果</>}</span>
                    <Button size="sm" variant="ghost" icon={<MessageCirclePlus size={14} />} data-testid={`log-issue-${issue.id}`} onClick={() => { setEditing({ ...issue }); setIsNew(false); }}>追加进展</Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {!visible.length && (
        <section className="panel">
          <EmptyState title={derived.length ? '没有匹配的问题' : '还没有问题记录'} description={derived.length ? '尝试更换搜索关键词或筛选条件。' : '点击右上角「登记问题」，记录项目实施中的第一个阻塞、缺陷或待确认事项。'} action={hasFilter ? <Button icon={<Search size={15} />} onClick={clearFilters}>清除筛选</Button> : undefined} />
        </section>
      )}

      {editing && (
        <IssueEditor
          initial={editing}
          isNew={isNew}
          existingIds={state.issues.map((i) => i.id)}
          onClose={() => setEditing(null)}
          onSave={save}
          onDelete={isNew ? undefined : remove}
        />
      )}
    </div>
  );
}

interface IssueEditorProps {
  initial: IssueRecord;
  isNew: boolean;
  existingIds: string[];
  onClose: () => void;
  onSave: (issue: IssueRecord, previousId?: string) => void;
  onDelete?: (issue: IssueRecord) => void;
}

function IssueEditor({ initial, isNew, existingIds, onClose, onSave, onDelete }: IssueEditorProps) {
  const [draft, setDraft] = useState<IssueRecord>({ ...initial });
  const [draftLog, setDraftLog] = useState('');
  const [error, setError] = useState('');
  const set = <K extends keyof IssueRecord>(key: K, value: IssueRecord[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  const today = formatISO(new Date());
  const logs = progressEntries(draft.progress);

  function changeStatus(next: IssueStatus) {
    const closing = isIssueClosed(next);
    setDraft((prev) => ({
      ...prev, status: next,
      resolvedDate: closing ? (prev.resolvedDate || today) : '',
      verification: closing ? prev.verification : '',
    }));
  }

  function submit() {
    const id = draft.id.trim();
    if (!id) { setError('问题编号不能为空'); return; }
    if (existingIds.some((x) => x === id && x !== initial.id)) { setError(`问题编号 ${id} 已存在`); return; }
    if (!draft.title.trim()) { setError('问题标题不能为空'); return; }
    if (!draft.registeredDate) { setError('请填写登记日期'); return; }
    if (!draft.owner.trim()) { setError('请指定问题责任人'); return; }
    const isClosed = isIssueClosed(draft.status);
    if (isClosed && !draft.resolvedDate) { setError('已闭环问题必须填写实际解决日期'); return; }
    if (isClosed && !draft.verification.trim()) { setError('已闭环问题必须填写验证结论（验证方式、结果与确认人）'); return; }
    if (!isClosed && draft.resolvedDate) { setError('只有「已解决 / 已关闭」状态可以填写实际解决日期；重新打开问题时请清空该日期'); return; }
    if (draft.resolvedDate && draft.registeredDate && draft.resolvedDate < draft.registeredDate) { setError('实际解决日期不能早于登记日期'); return; }
    onSave({
      id, registeredDate: draft.registeredDate, title: draft.title.trim(), category: draft.category, severity: draft.severity as IssueSeverity,
      stage: draft.stage.trim(), source: draft.source.trim(), relatedTask: draft.relatedTask.trim(), relatedMilestone: draft.relatedMilestone.trim(),
      impact: draft.impact.trim(), owner: draft.owner.trim(), status: draft.status, dueDate: draft.dueDate,
      rootCause: draft.rootCause.trim(), solution: draft.solution.trim(), progress: appendProgress(draft.progress, draftLog),
      resolvedDate: isClosed ? draft.resolvedDate : '', verification: isClosed ? draft.verification.trim() : '',
    }, isNew ? undefined : initial.id);
  }

  return (
    <Modal open size="xl" eyebrow="ISSUE RECORD" title={isNew ? '登记问题' : `${initial.id} · 编辑问题 / 追加进展`} onClose={onClose}
      footer={<>
        {onDelete && <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => onDelete(draft)}>删除问题</Button>}
        <span className="spacer" /><Button onClick={onClose}>取消</Button><Button variant="primary" icon={<CheckCircle2 size={16} />} data-testid="save-issue" onClick={submit}>{isNew ? '保存登记' : '保存修改'}</Button>
      </>}
    >
      {error && <div className="form-error">{error}</div>}
      <FormSection title="问题登记信息" hint="编号可用于会议、周报和处理记录互相引用；风险是前瞻判断，问题登记是已发生事项的留痕">
        <FormField label="问题编号" required><input id="issue-id" value={draft.id} onChange={(e) => set('id', e.target.value)} /></FormField>
        <FormField label="登记日期" required><input id="issue-registered-date" type="date" value={draft.registeredDate} onChange={(e) => set('registeredDate', e.target.value)} /></FormField>
        <FormField label="问题标题" required wide><input id="issue-title" value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder="一句话描述已发生的问题 / 阻塞 / 待确认事项" /></FormField>
        <FormField label="问题类别"><select id="issue-category" value={draft.category} onChange={(e) => set('category', e.target.value)}>{Array.from(new Set([...ISSUE_CATEGORIES, draft.category])).map((c) => <option key={c}>{c}</option>)}</select></FormField>
        <FormField label="严重程度"><select id="issue-severity" value={draft.severity} onChange={(e) => set('severity', e.target.value as IssueSeverity)}>{ISSUE_SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select></FormField>
        <FormField label="所属阶段"><input id="issue-stage" value={draft.stage} onChange={(e) => set('stage', e.target.value)} placeholder="例如 03 开发与集成" /></FormField>
        <FormField label="发现来源"><input id="issue-source" value={draft.source} onChange={(e) => set('source', e.target.value)} placeholder="例如 集成测试；风险 R-D01、插单 X-D01" /></FormField>
        <FormField label="关联任务"><input id="issue-related-task" value={draft.relatedTask} onChange={(e) => set('relatedTask', e.target.value)} placeholder="例如 DEMO-08（多个用 / 分隔）" /></FormField>
        <FormField label="关联里程碑"><input id="issue-related-milestone" value={draft.relatedMilestone} onChange={(e) => set('relatedMilestone', e.target.value)} placeholder="例如 M2" /></FormField>
        <FormField label="影响说明" wide><textarea id="issue-impact" rows={2} value={draft.impact} onChange={(e) => set('impact', e.target.value)} placeholder="影响哪些交付、进度、质量或验收，影响多大" /></FormField>
      </FormSection>

      <FormSection title="原因分析与解决措施" hint="随排查进展持续更新，不只记录现象">
        <FormField label="原因分析" wide><textarea id="issue-root-cause" rows={3} value={draft.rootCause} onChange={(e) => set('rootCause', e.target.value)} placeholder="已确认的根因或当前判断、待验证的怀疑点" /></FormField>
        <FormField label="解决措施" wide><textarea id="issue-solution" rows={3} value={draft.solution} onChange={(e) => set('solution', e.target.value)} placeholder="采取的处理方案、临时规避手段、需要的资源与下一步计划" /></FormField>
      </FormSection>

      <FormSection title="责任与闭环" hint="状态改为「已解决 / 已关闭」时须补齐日期和验证结论">
        <FormField label="当前状态" required><select id="issue-status" value={draft.status} onChange={(e) => changeStatus(e.target.value as IssueStatus)}>{ISSUE_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></FormField>
        <FormField label="责任人" required><input id="issue-owner" value={draft.owner} onChange={(e) => set('owner', e.target.value)} placeholder="主责推进人；多人用 / 分隔" /></FormField>
        <FormField label="计划解决日期"><input id="issue-due" type="date" value={draft.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></FormField>
        <FormField label="实际解决日期"><input id="issue-resolved-date" type="date" value={draft.resolvedDate} disabled={!isIssueClosed(draft.status)} onChange={(e) => set('resolvedDate', e.target.value)} /></FormField>
        <FormField label="验证结论" wide hint="仅在已解决或已关闭时必填：说明验证方式、验证结果、证据位置及确认人"><textarea id="issue-verification" rows={3} value={draft.verification} disabled={!isIssueClosed(draft.status)} onChange={(e) => set('verification', e.target.value)} placeholder="例如：回归验证通过，连续观察 3 天无异常，责任人确认关闭；证据为测试记录 V1.0" /></FormField>
      </FormSection>

      <FormSection title="处理过程记录" hint="历史记录只追加、不覆盖；保存时自动写入本机时间">
        <div className="issue-progress-editor">
          {logs.length ? (
            <ol className="issue-timeline">{logs.map((text, index) => <li key={index}><span className="timeline-dot" /><p>{text}</p></li>)}</ol>
          ) : <p className="issue-empty">尚未登记处理经过。可在下方补充第一条现象、动作或客户答复。</p>}
          <FormField label="追加一条进展" wide hint="记录处理动作、结果、证据或下一步；多行会自动归属同一时间戳">
            <textarea id="issue-new-log" rows={3} value={draftLog} onChange={(e) => setDraftLog(e.target.value)} placeholder="例如：已定位原因并完成调整，计划在测试环境回归验证…" />
          </FormField>
        </div>
      </FormSection>
    </Modal>
  );
}

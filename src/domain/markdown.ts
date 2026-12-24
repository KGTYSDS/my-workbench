import {
  CLOSING_SECTION,
  CURRENT_SCHEMA_VERSION,
  DONE_SECTION,
  LEGACY_DONE_SECTION,
  NEXT_SECTION,
  SOURCE_FILES,
  type Decision,
  type DecisionStatus,
  type DoneItem,
  type InsertTask,
  type IssueRecord,
  type IssueSeverity,
  type IssueStatus,
  type MarkdownFiles,
  type Milestone,
  type ReportMaterials,
  type Risk,
  type RiskLevel,
  type RiskStatus,
  type SourceFileName,
  type Task,
  type UpcomingItem,
  type WorkbenchState,
} from './model';

type RawRow = Record<string, string>;

const clean = (v: string | undefined): string => {
  const s = (v ?? '').trim();
  return s === '-' ? '' : s.replace(/<br\s*\/?>/gi, '\n');
};

const cleanNullableInt = (v: string | undefined): number | null => {
  const s = clean(v);
  if (!/^-?\d+$/.test(s)) return null;
  return Number(s);
};

const cleanNumber = (v: string | undefined, fallback = 0): number => {
  const n = Number(clean(v));
  return Number.isFinite(n) ? n : fallback;
};

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function parseTableFromLines(lines: string[]): RawRow[] {
  const tableLines = lines.filter((l) => l.trim().startsWith('|'));
  if (tableLines.length < 2) return [];
  const headers = splitRow(tableLines[0]);
  const isSeparator = (cells: string[]) => cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
  return tableLines
    .slice(1)
    .map(splitRow)
    .filter((cells) => cells.length > 1 && !isSeparator(cells))
    .map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ''])));
}

export function parseFirstTable(raw: string): RawRow[] {
  return parseTableFromLines(raw.split(/\r?\n/));
}

function parseSections(raw: string): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current = '';
  for (const line of raw.split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      current = heading[1];
      sections.set(current, []);
    } else if (current) {
      sections.get(current)!.push(line);
    }
  }
  return sections;
}

function parseTasks(raw: string): Task[] {
  return parseFirstTable(raw).map((r) => ({
    id: clean(r['任务编号']),
    stage: clean(r['阶段']),
    name: clean(r['任务名称']),
    deliverable: clean(r['工作内容/交付物']),
    dependency: clean(r['前置依赖']),
    owner: clean(r['负责人']),
    priority: clean(r['优先级']),
    startWeek: cleanNullableInt(r['开始周']),
    endWeek: cleanNullableInt(r['完成周']),
    planStart: clean(r['计划开始']),
    planEnd: clean(r['计划完成']),
    status: clean(r['状态']) || '未开始',
    progress: clean(r['完成率']) === '' ? null : cleanNumber(r['完成率']),
    milestone: clean(r['里程碑']),
    taskType: clean(r['任务类型']) || '计划内',
    delayReason: clean(r['延期原因']),
    blocker: clean(r['阻塞/风险']),
    currentPromise: clean(r['当前承诺']),
    completedAt: clean(r['实际完成日']),
    note: clean(r['备注']),
  }));
}

function parseMilestones(raw: string): Milestone[] {
  return parseFirstTable(raw).map((r) => ({
    id: clean(r['里程碑']),
    name: clean(r['名称']),
    relatedTasks: clean(r['关联任务']),
    sowClause: clean(r['SOW条款']),
    planWeek: cleanNullableInt(r['计划周']),
    planDate: clean(r['计划日期']),
    acceptanceMethod: clean(r['验收方式']),
    achievement: clean(r['达成判定']),
    acceptance: clean(r['验收标准']),
    deliverables: clean(r['验收交付物']),
    acceptor: clean(r['验收人']),
    actualDate: clean(r['实际达成日期']),
    evidence: clean(r['验收证据/结论']),
    remarks: clean(r['口径/备注']),
  }));
}

function parseRisks(raw: string): Risk[] {
  return parseFirstTable(raw).map((r) => ({
    id: clean(r['编号']),
    foundDate: clean(r['发现日期']),
    category: clean(r['类别']),
    description: clean(r['风险/问题描述']),
    source: clean(r['来源']),
    impact: clean(r['对上线/验收的影响']),
    level: (clean(r['等级']) || '中') as RiskLevel,
    owner: clean(r['责任人']),
    response: clean(r['应对措施']),
    targetClose: clean(r['计划关闭']),
    status: (clean(r['状态']) || '待处理') as RiskStatus,
    reportFlag: clean(r['进周报']) === '是',
  }));
}

function parseInserts(raw: string): InsertTask[] {
  return parseFirstTable(raw).map((r) => ({
    id: clean(r['插单编号']),
    registeredDate: clean(r['登记日期']),
    source: clean(r['来源']),
    item: clean(r['事项']),
    value: cleanNumber(r['价值分'], 1),
    urgency: cleanNumber(r['紧急度'], 1),
    effortDays: cleanNumber(r['预估人天'], 1),
    displacedTask: clean(r['挤占的计划任务']),
    approver: clean(r['批准人']),
    decision: clean(r['决定']),
    tableId: clean(r['落表编号']),
    conclusion: clean(r['结论/备注']),
  }));
}

function parseDecisions(raw: string): Decision[] {
  return parseFirstTable(raw).map((r) => ({
    id: clean(r['编号']),
    item: clean(r['事项']),
    reason: clean(r['为什么要您定']),
    optionA: clean(r['选项A']),
    optionB: clean(r['选项B']),
    recommendation: clean(r['我的建议']),
    deadline: clean(r['截止日']),
    status: (clean(r['状态']) || '待答复') as DecisionStatus,
    answer: clean(r['答复/结论']),
  }));
}

function parseIssues(raw: string): IssueRecord[] {
  return parseFirstTable(raw).map((r) => ({
    id: clean(r['编号']),
    registeredDate: clean(r['登记日期']),
    title: clean(r['问题标题']),
    category: clean(r['问题类别']) || '实施问题',
    severity: (clean(r['严重程度']) || '中') as IssueSeverity,
    stage: clean(r['所属阶段']),
    source: clean(r['发现来源']),
    relatedTask: clean(r['关联任务']),
    relatedMilestone: clean(r['关联里程碑']),
    impact: clean(r['影响说明']),
    owner: clean(r['责任人']),
    status: (clean(r['处理状态']) || '待处理') as IssueStatus,
    dueDate: clean(r['计划解决']),
    rootCause: clean(r['原因分析']),
    solution: clean(r['解决措施']),
    progress: clean(r['过程记录']),
    resolvedDate: clean(r['实际解决']),
    verification: clean(r['验证结论']),
  }));
}

function parseMaterials(raw: string): ReportMaterials {
  const sections = parseSections(raw);
  const doneRows = parseTableFromLines(sections.get(DONE_SECTION) ?? sections.get(LEGACY_DONE_SECTION) ?? []);
  const nextRows = parseTableFromLines(sections.get(NEXT_SECTION) ?? []);
  const done: DoneItem[] = doneRows.map((r) => ({
    item: clean(r['事项']),
    result: clean(r['一句话结果']),
    completedAt: clean(r['完成日']),
  }));
  const upcoming: UpcomingItem[] = nextRows.map((r) => ({
    date: clean(r['日期']),
    plan: clean(r['安排']),
    note: clean(r['说明']),
  }));
  const closingLines = (sections.get(CLOSING_SECTION) ?? []).map((l) => l.trim()).filter(Boolean);
  const closing = closingLines.join('\n').replace(/^-\s*/, '');
  return { done, upcoming, closing };
}

function parseWeeklyReport(raw: string): WorkbenchState['weeklyReport'] {
  const body = raw
    .split(/\r?\n/)
    .filter((l) => !/^#\s/.test(l) && !/^>\s/.test(l))
    .join('\n')
    .trim();
  return { body, customized: body.length > 0, updatedAt: '' };
}

export function parseWorkbench(files: MarkdownFiles): WorkbenchState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    meta: { updatedAt: '', seededAt: '' },
    tasks: parseTasks(files['01_任务台账.md']),
    milestones: parseMilestones(files['02_里程碑.md']),
    risks: parseRisks(files['03_风险台账.md']),
    inserts: parseInserts(files['04_插单池.md']),
    decisions: parseDecisions(files['05_待拍板.md']),
    issues: parseIssues(files['08_问题登记.md'] ?? ''),
    materials: parseMaterials(files['06_汇报素材.md']),
    weeklyReport: parseWeeklyReport(files['07_周报草稿.md']),
  };
}

function cell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value).trim();
  if (!raw) return '-';
  return raw.replace(/\|/g, '／').replace(/\r?\n/g, '<br>');
}

function makeTable(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  return [
    `| ${headers.join(' | ')} |`,
    `|${headers.map(() => '---').join('|')}|`,
    ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
  ].join('\n');
}

export function serializeTasks(tasks: Task[], dateLabel: string): string {
  const headers = ['任务编号', '阶段', '任务名称', '工作内容/交付物', '前置依赖', '负责人', '优先级', '开始周', '完成周', '计划开始', '计划完成', '状态', '完成率', '里程碑', '任务类型', '延期原因', '阻塞/风险', '当前承诺', '实际完成日', '备注'];
  return [
    '# 01 任务台账',
    '',
    `> 由 React 工作台导出，${dateLabel}。`,
    '',
    makeTable(headers, tasks.map((t) => [
      t.id, t.stage, t.name, t.deliverable, t.dependency, t.owner, t.priority, t.startWeek, t.endWeek,
      t.planStart, t.planEnd, t.status, t.progress, t.milestone, t.taskType, t.delayReason, t.blocker, t.currentPromise, t.completedAt, t.note,
    ])),
    '',
  ].join('\n');
}

export function serializeMilestones(milestones: Milestone[]): string {
  const headers = ['里程碑', '名称', '关联任务', 'SOW条款', '计划周', '计划日期', '验收方式', '验收标准', '验收交付物', '验收人', '达成判定', '实际达成日期', '验收证据/结论', '口径/备注'];
  return [
    '# 02 里程碑',
    '',
    '> 里程碑对应合同/SOW 的验收节点：SOW 条款、验收方式、标准、交付物、责任人、实际达成日期与验收证据均可在工作台维护。',
    '',
    makeTable(headers, milestones.map((m) => [
      m.id, m.name, m.relatedTasks, m.sowClause, m.planWeek, m.planDate, m.acceptanceMethod, m.acceptance, m.deliverables,
      m.acceptor, m.achievement, m.actualDate, m.evidence, m.remarks,
    ])),
    '',
  ].join('\n');
}

export function serializeIssues(issues: IssueRecord[], dateLabel: string): string {
  const headers = ['编号', '登记日期', '问题标题', '问题类别', '严重程度', '所属阶段', '发现来源', '关联任务', '关联里程碑', '影响说明', '责任人', '处理状态', '计划解决', '原因分析', '解决措施', '过程记录', '实际解决', '验证结论'];
  return [
    '# 08 问题登记',
    '',
    `> 项目实施过程问题登记与跟进记录；由 React 工作台维护，${dateLabel}。问题与风险台账分开：风险是前瞻性判断，问题登记是已发生事项的实施留痕。`,
    '',
    makeTable(headers, issues.map((x) => [
      x.id, x.registeredDate, x.title, x.category, x.severity, x.stage, x.source, x.relatedTask, x.relatedMilestone,
      x.impact, x.owner, x.status, x.dueDate, x.rootCause, x.solution, x.progress, x.resolvedDate, x.verification,
    ])),
    '',
    '> 过程记录采用 [YYYY-MM-DD HH:mm] 内容 的逐行时间戳格式保存；状态流转会自动追加留痕。',
    '',
  ].join('\n');
}

export function serializeRisks(risks: Risk[], dateLabel: string): string {
  const headers = ['编号', '发现日期', '类别', '风险/问题描述', '来源', '对上线/验收的影响', '等级', '责任人', '应对措施', '计划关闭', '状态', '进周报'];
  return [
    '# 03 风险台账',
    '',
    `> 由 React 工作台导出，${dateLabel}。`,
    '',
    makeTable(headers, risks.map((r) => [r.id, r.foundDate, r.category, r.description, r.source, r.impact, r.level, r.owner, r.response, r.targetClose, r.status, r.reportFlag ? '是' : '否'])),
    '',
  ].join('\n');
}

export function serializeInserts(inserts: InsertTask[], dateLabel: string): string {
  const headers = ['插单编号', '登记日期', '来源', '事项', '价值分', '紧急度', '预估人天', '挤占的计划任务', '批准人', '决定', '落表编号', '结论/备注'];
  return [
    '# 04 插单池',
    '',
    `> 由 React 工作台导出，${dateLabel}。`,
    '',
    makeTable(headers, inserts.map((x) => [x.id, x.registeredDate, x.source, x.item, x.value, x.urgency, x.effortDays, x.displacedTask, x.approver, x.decision, x.tableId, x.conclusion])),
    '',
    '> 怎么用：① 现场临时任务先登记在这里，不直接改 01 表；② WSJF = 价值分 × 紧急度 ÷ 预估人天，排序即优先级；③ 决定为「已接」时，写清挤占了哪个计划任务，并同步调整该任务的「当前承诺」与「延期原因」；④ 排期到下轮或已拒的，写清结论。',
    '',
  ].join('\n');
}

export function serializeDecisions(decisions: Decision[], dateLabel: string): string {
  const headers = ['编号', '事项', '为什么要您定', '选项A', '选项B', '我的建议', '截止日', '状态', '答复/结论'];
  return [
    '# 05 待拍板事项',
    '',
    `> 由 React 工作台导出，${dateLabel}。`,
    '',
    makeTable(headers, decisions.map((d) => [d.id, d.item, d.reason, d.optionA, d.optionB, d.recommendation, d.deadline, d.status, d.answer])),
    '',
  ].join('\n');
}

export function serializeMaterials(materials: ReportMaterials): string {
  const done = makeTable(['事项', '一句话结果', '完成日'], materials.done.map((d) => [d.item, d.result, d.completedAt]));
  const upcoming = makeTable(['日期', '安排', '说明'], materials.upcoming.map((n) => [n.date, n.plan, n.note]));
  return [
    '# 06 汇报素材',
    '',
    '> 周报第一段「本周已完成」与第四段「后续安排」从这里取：已完成事项按人工挑选的顺序展示并带完成日；「下周计划交付」由 01 任务台账自动筛（只取重新承诺到未来 7 天且未完成的任务，历史逾期承诺单独提示重排）；「风险」由 03 风险台账自动筛（只取「进周报=是」的）；「需要您定」由 05 待拍板自动筛。',
    '',
    `## ${DONE_SECTION}`,
    '',
    done,
    '',
    `## ${NEXT_SECTION}`,
    '',
    upcoming,
    '',
    `## ${CLOSING_SECTION}`,
    '',
    `- ${materials.closing || '以上，请指示。'}`,
    '',
  ].join('\n');
}

export function serializeWeeklyReport(report: WorkbenchState['weeklyReport'], dateLabel: string): string {
  if (!report.customized) {
    return [
      '# 07 周报草稿',
      '',
      '> 由 React 工作台周报页提交写回。首次打开时，周报页会自动生成精简草稿（每段最多 3 条），正文可直接编辑；提交后正文写回本文件，下次打开自动带出。',
      '> 下方正文为空表示尚未提交过周报；一旦提交，会被替换为实际正文。',
      '',
    ].join('\n');
  }
  return [
    '# 07 周报草稿',
    '',
    `> 由 React 工作台周报页提交，${dateLabel}。可直接编辑正文，重新生成草稿前请先确认。`,
    '',
    report.body.trim(),
    '',
  ].join('\n');
}

export function serializeWorkbench(state: WorkbenchState, date = new Date()): MarkdownFiles {
  const label = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return {
    '01_任务台账.md': serializeTasks(state.tasks, label),
    '02_里程碑.md': serializeMilestones(state.milestones),
    '03_风险台账.md': serializeRisks(state.risks, label),
    '04_插单池.md': serializeInserts(state.inserts, label),
    '05_待拍板.md': serializeDecisions(state.decisions, label),
    '06_汇报素材.md': serializeMaterials(state.materials),
    '07_周报草稿.md': serializeWeeklyReport(state.weeklyReport, label),
    '08_问题登记.md': serializeIssues(state.issues, label),
  };
}

/** 将任意 Markdown 文件集合规整为规定文件名（含 08 问题登记），缺文件时抛出可读错误。 */
export function normalizeImportedFiles(input: Record<string, string>): MarkdownFiles {
  const result = {} as MarkdownFiles;
  const missing: string[] = [];
  for (const name of SOURCE_FILES) {
    const foundKey = Object.keys(input).find((k) => k === name || k.replace(/\\/g, '/').split('/').pop() === name);
    if (!foundKey) {
      if (name === '08_问题登记.md') {
        result[name] = serializeIssues([], '导入时自动初始化');
        continue;
      }
      missing.push(name);
    }
    else result[name] = input[foundKey];
  }
  if (missing.length) throw new Error(`缺少数据文件：${missing.join('、')}`);
  return result;
}

export const SOURCE_FILES = [
  '01_任务台账.md',
  '02_里程碑.md',
  '03_风险台账.md',
  '04_插单池.md',
  '05_待拍板.md',
  '06_汇报素材.md',
  '07_周报草稿.md',
  '08_问题登记.md',
] as const;

export type SourceFileName = (typeof SOURCE_FILES)[number];
export const CURRENT_SCHEMA_VERSION = 3;
export type MarkdownFiles = Record<SourceFileName, string>;

export const DONE_SECTION = '已完成（本周要报的，从台账里挑主要的）';
/** 早期导出的素材文件仍使用旧标题，读取时需兼容。 */
export const LEGACY_DONE_SECTION = '已完成（本月要报的，从台账里挑主要的）';
export const NEXT_SECTION = '后续安排';
export const CLOSING_SECTION = '收尾';

export type RiskLevel = '高' | '中高' | '中' | '低';
export type RiskStatus = '待处理' | '进行中' | '已关闭' | '已转为变更';
export type DecisionStatus = '待答复' | '已定' | '已关闭';
export type IssueSeverity = '高' | '中' | '低';
export type IssueStatus = '待处理' | '处理中' | '待验证' | '已解决' | '已关闭' | '挂起';

export interface Task {
  id: string;
  stage: string;
  name: string;
  deliverable: string;
  dependency: string;
  owner: string;
  priority: string;
  startWeek: number | null;
  endWeek: number | null;
  planStart: string;
  planEnd: string;
  status: string;
  /** 0–1；null 表示尚未填写 */
  progress: number | null;
  milestone: string;
  taskType: string;
  delayReason: string;
  blocker: string;
  currentPromise: string;
  /** 实际完成日（YYYY-MM-DD）；未完成或尚未补录时为空，不能用计划/承诺日代替。 */
  completedAt: string;
  note: string;
}

export interface Milestone {
  id: string;
  name: string;
  relatedTasks: string;
  /** 合同 / SOW 验收条款编号 */
  sowClause: string;
  planWeek: number | null;
  planDate: string;
  /** 验收方式 / 验收动作 */
  acceptanceMethod: string;
  achievement: string;
  acceptance: string;
  /** 该节点需提交的验收交付物 / 证据材料 */
  deliverables: string;
  acceptor: string;
  /** 实际达成 / 验收通过日期 */
  actualDate: string;
  /** 验收证据、会议纪要或结论 */
  evidence: string;
  remarks: string;
}

/** 项目实施过程中的问题登记与跟进记录（独立于前瞻性的风险台账）。 */
export interface IssueRecord {
  id: string;
  registeredDate: string;
  title: string;
  category: string;
  severity: IssueSeverity;
  stage: string;
  source: string;
  relatedTask: string;
  relatedMilestone: string;
  impact: string;
  owner: string;
  status: IssueStatus;
  dueDate: string;
  rootCause: string;
  solution: string;
  /** 带时间戳的实施过程 / 跟进留痕，多行文本 */
  progress: string;
  resolvedDate: string;
  verification: string;
}

export interface Risk {
  id: string;
  foundDate: string;
  category: string;
  description: string;
  source: string;
  impact: string;
  level: RiskLevel;
  owner: string;
  response: string;
  targetClose: string;
  status: RiskStatus;
  reportFlag: boolean;
}

export interface InsertTask {
  id: string;
  registeredDate: string;
  source: string;
  item: string;
  value: number;
  urgency: number;
  effortDays: number;
  displacedTask: string;
  approver: string;
  decision: string;
  tableId: string;
  conclusion: string;
}

export interface Decision {
  id: string;
  item: string;
  reason: string;
  optionA: string;
  optionB: string;
  recommendation: string;
  deadline: string;
  status: DecisionStatus;
  answer: string;
}

export interface DoneItem {
  item: string;
  result: string;
  completedAt: string;
}

export interface UpcomingItem {
  date: string;
  plan: string;
  note: string;
}

export interface ReportMaterials {
  done: DoneItem[];
  upcoming: UpcomingItem[];
  closing: string;
}

export interface WeeklyReport {
  body: string;
  customized: boolean;
  updatedAt: string;
}

export interface WorkbenchState {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION;
  meta: {
    updatedAt: string;
    seededAt: string;
  };
  tasks: Task[];
  milestones: Milestone[];
  risks: Risk[];
  inserts: InsertTask[];
  decisions: Decision[];
  issues: IssueRecord[];
  materials: ReportMaterials;
  weeklyReport: WeeklyReport;
}

export interface Snapshot {
  id: string;
  label: string;
  createdAt: string;
  state: WorkbenchState;
}

export const TASK_STATUSES = ['未开始', '进行中', '待外部确认', '已完成', '已取消'];
export const TASK_PRIORITIES = ['T0', 'T1', 'T2'];
export const TASK_TYPES = ['计划内', '插单', '其他'];
export const MILESTONE_STATES = ['未达成', '已达成', '已延期', '已取消'];
export const RISK_LEVELS: RiskLevel[] = ['高', '中高', '中', '低'];
export const RISK_STATUSES: RiskStatus[] = ['待处理', '进行中', '已关闭', '已转为变更'];
export const DECISION_STATUSES: DecisionStatus[] = ['待答复', '已定', '已关闭'];
export const INSERT_DECISIONS = ['待评估', '已接', '排期到下轮', '已拒'];
export const ISSUE_SEVERITIES: IssueSeverity[] = ['高', '中', '低'];
export const ISSUE_STATUSES: IssueStatus[] = ['待处理', '处理中', '待验证', '已解决', '已关闭', '挂起'];
export const ISSUE_CATEGORIES = ['实施问题', '环境/权限', '数据迁移', '容量/性能', '接口/兼容', '缺陷', '需求澄清', '验收/文档', '其他'];
export const MILESTONE_OUTCOMES = ['未达成', '已达成', '已延期', '已取消'];

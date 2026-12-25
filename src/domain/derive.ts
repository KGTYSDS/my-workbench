import { diffDays, formatISO, parseLocalDate, startOfDay, weekDate } from './dates';
import type { Decision, InsertTask, IssueRecord, IssueStatus, Risk, Task, WorkbenchState } from './model';

export type Health = '已完成' | '执行延期' | '执行滞后' | '基线已延' | '正常' | '待定' | '已取消';

export interface TaskInsight {
  task: Task;
  planEnd: Date | null;
  promise: Date | null;
  done: boolean;
  cancelled: boolean;
  /** 基线漂移：当前承诺 − 计划完成（天） */
  drift: number;
  /** 执行延期：今天 − 当前承诺（天） */
  overdue: number;
  /** 0–100 */
  progressPercent: number;
  health: Health;
}

export function deriveTasks(tasks: Task[], today = new Date()): TaskInsight[] {
  const current = startOfDay(today);
  return tasks.map((task) => {
    const planEnd = parseLocalDate(task.planEnd);
    const promise = parseLocalDate(task.currentPromise);
    const done = task.status === '已完成';
    const cancelled = task.status === '已取消';
    const drift = promise && planEnd ? Math.max(0, diffDays(promise, planEnd)) : 0;
    const overdue = !done && !cancelled && promise ? Math.max(0, diffDays(current, promise)) : 0;
    let health: Health = '正常';
    if (cancelled) health = '已取消';
    else if (done) health = '已完成';
    else if (!promise) health = '待定';
    else if (overdue > 7) health = '执行延期';
    else if (overdue > 0) health = '执行滞后';
    else if (drift > 0) health = '基线已延';
    return {
      task,
      planEnd,
      promise,
      done,
      cancelled,
      drift,
      overdue,
      progressPercent: Math.round(Math.max(0, Math.min(1, task.progress ?? 0)) * 100),
      health,
    };
  });
}

export function committedTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => t.status !== '已完成' && t.status !== '已取消' && Boolean(parseLocalDate(t.currentPromise)))
    .sort((a, b) => (parseLocalDate(a.currentPromise)!.getTime() - parseLocalDate(b.currentPromise)!.getTime()));
}

export function riskRank(level: string): number {
  const order: Record<string, number> = { 高: 0, 中高: 1, 中: 2, 低: 3 };
  return order[level] ?? 9;
}

export function sortRisks(risks: Risk[], closedLast = true): Risk[] {
  return risks.slice().sort((a, b) => {
    if (closedLast) {
      const aClosed = a.status === '已关闭' ? 1 : 0;
      const bClosed = b.status === '已关闭' ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
    }
    const byLevel = riskRank(a.level) - riskRank(b.level);
    if (byLevel !== 0) return byLevel;
    return a.targetClose.localeCompare(b.targetClose);
  });
}

export interface InsertScore extends InsertTask {
  wsjf: number;
  rank: number;
}

export function scoreInserts(inserts: InsertTask[]): InsertScore[] {
  return inserts
    .map((item) => ({ ...item, wsjf: item.effortDays > 0 ? (item.value * item.urgency) / item.effortDays : 0, rank: 0 }))
    .sort((a, b) => b.wsjf - a.wsjf)
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

export interface StageProgress {
  stage: string;
  total: number;
  done: number;
  ratio: number;
}

export function stageProgress(tasks: Task[]): StageProgress[] {
  const map = new Map<string, { total: number; done: number }>();
  for (const t of tasks) {
    const key = t.stage || '未分组';
    const cur = map.get(key) ?? { total: 0, done: 0 };
    cur.total += 1;
    if (t.status === '已完成') cur.done += 1;
    map.set(key, cur);
  }
  return [...map.entries()]
    .map(([stage, value]) => ({ stage, ...value, ratio: value.total ? value.done / value.total : 0 }))
    .sort((a, b) => (parseInt(a.stage, 10) || 0) - (parseInt(b.stage, 10) || 0));
}

export interface WorkbenchKpis {
  total: number;
  done: number;
  doing: number;
  late: number;
  drifted: number;
  driftDays: number;
  highRisks: number;
  openDecisions: number;
  completionRate: number;
}

export function computeKpis(state: WorkbenchState, today = new Date()): WorkbenchKpis {
  const insights = deriveTasks(state.tasks, today);
  const total = insights.length;
  const done = insights.filter((i) => i.done).length;
  return {
    total,
    done,
    doing: insights.filter((i) => i.task.status === '进行中').length,
    late: insights.filter((i) => i.overdue > 0).length,
    drifted: insights.filter((i) => i.drift > 0).length,
    driftDays: insights.reduce((sum, i) => sum + i.drift, 0),
    highRisks: state.risks.filter((r) => (r.level === '高' || r.level === '中高') && r.status !== '已关闭').length,
    openDecisions: state.decisions.filter((d) => d.status === '待答复').length,
    completionRate: total ? done / total : 0,
  };
}

function normalizeForScore(s: string): string {
  return s.replace(/[^\u4e00-\u9fa5]/g, '');
}

function recommendationScore(recommendation: string, option: string): number {
  if (!recommendation || !option) return 0;
  const a = normalizeForScore(recommendation);
  const b = normalizeForScore(option);
  if (!a || !b) return 0;
  let hit = 0;
  for (const ch of a) if (b.includes(ch)) hit += 1;
  return hit / a.length;
}

/** 依据建议文本与 A/B 选项的重合度，只高亮更贴近的一项；差距过小时不强行推荐。 */
export function pickRecommendedOption(decision: Pick<Decision, 'recommendation' | 'optionA' | 'optionB'>): 'A' | 'B' | '' {
  const sa = recommendationScore(decision.recommendation, decision.optionA);
  const sb = recommendationScore(decision.recommendation, decision.optionB);
  if (Math.abs(sa - sb) < 0.05 || Math.max(sa, sb) < 0.6) return '';
  return sa > sb ? 'A' : 'B';
}

export interface GanttWeek {
  week: number;
  date: Date;
  label: string;
}

export function buildGanttWeeks(tasks: Task[], extraWeeks = 0, w1Anchor?: string): GanttWeek[] {
  const weeks = tasks.flatMap((t) => {
    if (t.startWeek === null) return [];
    const end = t.endWeek === null ? t.startWeek : Math.max(t.startWeek, t.endWeek);
    const list: number[] = [];
    for (let w = t.startWeek; w <= end; w += 1) list.push(w);
    return list;
  });
  const min = weeks.length ? Math.min(...weeks) : 0;
  const max = weeks.length ? Math.max(...weeks) : 8;
  const result: GanttWeek[] = [];
  for (let w = min; w <= max + extraWeeks; w += 1) {
    const date = weekDate(w, w1Anchor);
    result.push({ week: w, date, label: `${date.getMonth() + 1}/${date.getDate()}` });
  }
  return result;
}

export function monthlyDone(state: WorkbenchState): number {
  return state.materials.done.length;
}

export const CLOSED_ISSUE_STATUSES: IssueStatus[] = ['已解决', '已关闭'];

export function isIssueClosed(status: IssueStatus | string): boolean {
  return status === '已解决' || status === '已关闭';
}

export function issueRank(severity: string): number {
  return ({ 高: 0, 中: 1, 低: 2 } as Record<string, number>)[severity] ?? 9;
}

export interface IssueInsight {
  issue: IssueRecord;
  closed: boolean;
  /** 未闭环且已超过计划解决日期 */
  overdue: boolean;
  overdueDays: number;
  ageDays: number;
}

/** 问题登记排序：未闭环在前，按严重程度、计划解决日期先后；已解决/已关闭沉底。 */
export function deriveIssues(issues: IssueRecord[], today = new Date()): IssueInsight[] {
  const current = startOfDay(today);
  return issues.map((issue) => {
    const closed = isIssueClosed(issue.status);
    const due = parseLocalDate(issue.dueDate);
    const overdueDays = !closed && due ? Math.max(0, diffDays(current, due)) : 0;
    const registered = parseLocalDate(issue.registeredDate);
    return {
      issue,
      closed,
      overdue: overdueDays > 0,
      overdueDays,
      ageDays: registered ? Math.max(0, diffDays(current, registered)) : 0,
    };
  }).sort((a, b) => {
    if (a.closed !== b.closed) return a.closed ? 1 : -1;
    const byRank = issueRank(a.issue.severity) - issueRank(b.issue.severity);
    if (byRank !== 0) return byRank;
    if (!a.issue.dueDate && b.issue.dueDate) return 1;
    if (a.issue.dueDate && !b.issue.dueDate) return -1;
    return a.issue.dueDate.localeCompare(b.issue.dueDate);
  });
}

export function nextIssueId(issues: IssueRecord[]): string {
  const max = issues.reduce((m, x) => {
    const n = /^ISS-(\d+)$/i.exec(x.id.trim());
    return n ? Math.max(m, Number(n[1])) : m;
  }, 0);
  return `ISS-${String(max + 1).padStart(3, '0')}`;
}

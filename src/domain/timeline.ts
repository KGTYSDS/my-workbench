import { formatISO, parseLocalDate } from './dates';
import type { Task, WorkbenchState } from './model';

export type CompletionKind = 'deliverable' | 'task';

export interface CompletionEvent {
  id: string;
  kind: CompletionKind;
  /** 已核验格式的真实完成日（YYYY-MM-DD）。 */
  date: string;
  title: string;
  detail: string;
  owner: string;
  stage: string;
  reference: string;
}

export interface CompletionTimeline {
  /** 有真实完成日的实绩，按完成日倒序（最近完成在最上面）。 */
  confirmed: CompletionEvent[];
  /** 已标为「已完成」但尚未补录实际完成日的台账任务。 */
  pendingTasks: Task[];
  /** 汇报素材里没有有效完成日的成果，不绘制到日期轴上。 */
  undatedDeliverables: string[];
  firstDate: string;
  lastDate: string;
  activeDays: number;
}

export function isValidISODate(value: string): boolean {
  const date = parseLocalDate(value);
  return date !== null && formatISO(date) === value;
}

/**
 * 实绩的两个来源各自独立，不互相推断日期：
 * 1. 汇报素材的已完成事项（人工记录的成果与真实完成日）；
 * 2. 任务台账中「已完成」且补录了实际完成日的任务。
 * 只有计划日/承诺日的任务会留在 pendingTasks，绝不冒充已发生的实绩。
 */
export function deriveCompletionTimeline(state: Pick<WorkbenchState, 'tasks' | 'materials'>): CompletionTimeline {
  const confirmed: CompletionEvent[] = [];
  const pendingTasks: Task[] = [];
  const undatedDeliverables: string[] = [];

  state.materials.done.forEach((done, index) => {
    const title = done.item.trim() || '未命名成果';
    if (!isValidISODate(done.completedAt)) {
      undatedDeliverables.push(title);
      return;
    }
    confirmed.push({
      id: `deliverable-${index}`,
      kind: 'deliverable',
      date: done.completedAt,
      title,
      detail: done.result.trim(),
      owner: '',
      stage: '汇报素材',
      reference: '已完成成果',
    });
  });

  state.tasks.forEach((task) => {
    if (task.status !== '已完成') return;
    if (!isValidISODate(task.completedAt)) {
      pendingTasks.push(task);
      return;
    }
    confirmed.push({
      id: `task-${task.id}`,
      kind: 'task',
      date: task.completedAt,
      title: task.name.trim() || '未命名任务',
      detail: task.deliverable.trim() || task.note.trim(),
      owner: task.owner.trim(),
      stage: task.stage.trim(),
      reference: task.id,
    });
  });

  confirmed.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  pendingTasks.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  return {
    confirmed,
    pendingTasks,
    undatedDeliverables,
    firstDate: confirmed[confirmed.length - 1]?.date ?? '',
    lastDate: confirmed[0]?.date ?? '',
    activeDays: new Set(confirmed.map((event) => event.date)).size,
  };
}

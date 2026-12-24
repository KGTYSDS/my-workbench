import { createSeedState } from '../domain/seed';
import { formatProgressStamp } from '../domain/dates';
import type {
  Decision,
  InsertTask,
  IssueRecord,
  Milestone,
  ReportMaterials,
  Risk,
  Task,
  WorkbenchState,
} from '../domain/model';

export type WorkbenchAction =
  | { type: 'task/upsert'; task: Task; previousId?: string }
  | { type: 'task/delete'; id: string }
  | { type: 'milestone/upsert'; milestone: Milestone; previousId?: string }
  | { type: 'milestone/delete'; id: string }
  | { type: 'risk/upsert'; risk: Risk; previousId?: string }
  | { type: 'risk/delete'; id: string }
  | { type: 'insert/upsert'; item: InsertTask; previousId?: string }
  | { type: 'insert/delete'; id: string }
  | { type: 'insert/score'; id: string; patch: Partial<Pick<InsertTask, 'value' | 'urgency' | 'effortDays'>> }
  | { type: 'decision/upsert'; decision: Decision; previousId?: string }
  | { type: 'decision/delete'; id: string }
  | { type: 'decision/answer'; id: string; answer: string }
  | { type: 'decision/status'; id: string; status: Decision['status'] }
  | { type: 'issue/upsert'; issue: IssueRecord; previousId?: string }
  | { type: 'issue/delete'; id: string }
  | { type: 'issue/log'; id: string; text: string }
  | { type: 'materials/set'; materials: ReportMaterials }
  | { type: 'report/set-body'; body: string }
  | { type: 'report/reset-auto' }
  | { type: 'state/replace'; state: WorkbenchState }
  | { type: 'state/reset'; state?: WorkbenchState }
  | { type: 'state/hydrate'; state: WorkbenchState };

type HasId = { id: string };

function upsert<T extends HasId>(list: T[], item: T, previousId?: string): T[] {
  const targetId = previousId ?? item.id;
  const index = list.findIndex((row) => row.id === targetId);
  if (index < 0) return [...list, item];
  const next = list.slice();
  next[index] = item;
  return next;
}

function touched(state: WorkbenchState, patch: Partial<WorkbenchState>): WorkbenchState {
  return {
    ...state,
    ...patch,
    meta: { ...state.meta, updatedAt: new Date().toISOString() },
  };
}

export function workbenchReducer(state: WorkbenchState, action: WorkbenchAction): WorkbenchState {
  switch (action.type) {
    case 'task/upsert':
      return touched(state, { tasks: upsert(state.tasks, action.task, action.previousId) });
    case 'task/delete':
      return touched(state, { tasks: state.tasks.filter((t) => t.id !== action.id) });
    case 'milestone/upsert':
      return touched(state, { milestones: upsert(state.milestones, action.milestone, action.previousId) });
    case 'milestone/delete':
      return touched(state, { milestones: state.milestones.filter((m) => m.id !== action.id) });
    case 'risk/upsert':
      return touched(state, { risks: upsert(state.risks, action.risk, action.previousId) });
    case 'risk/delete':
      return touched(state, { risks: state.risks.filter((r) => r.id !== action.id) });
    case 'insert/upsert':
      return touched(state, { inserts: upsert(state.inserts, action.item, action.previousId) });
    case 'insert/delete':
      return touched(state, { inserts: state.inserts.filter((x) => x.id !== action.id) });
    case 'insert/score':
      return touched(state, {
        inserts: state.inserts.map((x) => (x.id === action.id ? { ...x, ...action.patch } : x)),
      });
    case 'decision/upsert':
      return touched(state, { decisions: upsert(state.decisions, action.decision, action.previousId) });
    case 'decision/delete':
      return touched(state, { decisions: state.decisions.filter((d) => d.id !== action.id) });
    case 'decision/answer':
      return touched(state, {
        decisions: state.decisions.map((d) => (d.id === action.id ? { ...d, answer: action.answer } : d)),
      });
    case 'decision/status':
      return touched(state, {
        decisions: state.decisions.map((d) => (d.id === action.id ? { ...d, status: action.status } : d)),
      });
    case 'issue/upsert':
      return touched(state, { issues: upsert(state.issues, action.issue, action.previousId) });
    case 'issue/delete':
      return touched(state, { issues: state.issues.filter((x) => x.id !== action.id) });
    case 'issue/log': {
      const text = action.text.trim();
      if (!text) return state;
      return touched(state, {
        issues: state.issues.map((x) => {
          if (x.id !== action.id) return x;
          const stamp = formatProgressStamp();
          const lines = text.split(/\r?\n/).filter((l) => l.trim());
          // 多行记录共用本次提交时间；已有内容上追加。
          const entry = lines.map((l, i) => i === 0 ? `[${stamp}] ${l}` : `    ${l}`).join('\n');
          return { ...x, progress: x.progress.trim() ? `${x.progress.trimEnd()}\n${entry}` : entry };
        }),
      });
    }
    case 'materials/set':
      return touched(state, { materials: action.materials });
    case 'report/set-body':
      return touched(state, {
        weeklyReport: { body: action.body, customized: true, updatedAt: new Date().toISOString() },
      });
    case 'report/reset-auto':
      return touched(state, {
        weeklyReport: { body: '', customized: false, updatedAt: new Date().toISOString() },
      });
    case 'state/replace':
    case 'state/hydrate':
      return action.state;
    case 'state/reset':
      return action.state ?? createSeedState();
    default:
      return state;
  }
}

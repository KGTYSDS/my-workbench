import { CURRENT_SCHEMA_VERSION, type Snapshot, type WorkbenchState } from '../domain/model';
import { createSeedState } from '../domain/seed';

export const STATE_KEY = 'project-workbench.react.state.v1';
export const SNAPSHOTS_KEY = 'project-workbench.react.snapshots.v1';
export const MAX_SNAPSHOTS = 8;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * 校验并把旧版本地数据原地升级到当前结构。
 * v1（无问题登记）会补齐里程碑验收字段并带入初始问题盘点；
 * v2（无任务实际完成日）为任务补齐空的 completedAt，不推断历史实绩日期。
 */
export function normalizeWorkbenchState(value: unknown): WorkbenchState | null {
  if (!isRecord(value) || (value.schemaVersion !== 1 && value.schemaVersion !== 2 && value.schemaVersion !== CURRENT_SCHEMA_VERSION)) return null;
  if (!Array.isArray(value.tasks) || !Array.isArray(value.milestones) || !Array.isArray(value.risks) || !Array.isArray(value.inserts) || !Array.isArray(value.decisions)) return null;
  if (!isRecord(value.meta) || typeof value.meta.updatedAt !== 'string') return null;
  if (!isRecord(value.materials) || !Array.isArray(value.materials.done) || !Array.isArray(value.materials.upcoming)) return null;
  if (!isRecord(value.weeklyReport) || typeof value.weeklyReport.body !== 'string') return null;
  if (value.schemaVersion !== 1 && !Array.isArray(value.issues)) return null;
  const tasks = value.tasks.filter(isRecord).map((t) => ({ ...t, completedAt: text(t.completedAt) }));
  const milestones = value.milestones.filter(isRecord).map((m) => ({
    ...m,
    sowClause: text(m.sowClause),
    acceptanceMethod: text(m.acceptanceMethod),
    deliverables: text(m.deliverables),
    actualDate: text(m.actualDate),
    evidence: text(m.evidence),
  }));
  const issues = Array.isArray(value.issues)
    ? value.issues.filter(isRecord).map((raw) => ({
      id: text(raw.id), registeredDate: text(raw.registeredDate), title: text(raw.title), category: text(raw.category),
      severity: text(raw.severity) || '中', stage: text(raw.stage), source: text(raw.source), relatedTask: text(raw.relatedTask),
      relatedMilestone: text(raw.relatedMilestone), impact: text(raw.impact), owner: text(raw.owner), status: text(raw.status) || '待处理',
      dueDate: text(raw.dueDate), rootCause: text(raw.rootCause), solution: text(raw.solution), progress: text(raw.progress),
      resolvedDate: text(raw.resolvedDate), verification: text(raw.verification),
    }))
    : createSeedState().issues;
  return { ...value, schemaVersion: CURRENT_SCHEMA_VERSION, tasks, milestones, issues } as unknown as WorkbenchState;
}

export function isWorkbenchState(value: unknown): value is WorkbenchState {
  return normalizeWorkbenchState(value) !== null;
}

export function loadWorkbenchState(): WorkbenchState | null {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return normalizeWorkbenchState(parsed);
  } catch {
    return null;
  }
}

export function saveWorkbenchState(state: WorkbenchState): boolean {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadSnapshots(): Snapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const snapshots: Snapshot[] = [];
    for (const s of parsed) {
      if (!isRecord(s) || typeof s.id !== 'string' || typeof s.createdAt !== 'string') continue;
      const state = normalizeWorkbenchState(s.state);
      if (state) snapshots.push({ id: s.id, label: typeof s.label === 'string' ? s.label : '快照', createdAt: s.createdAt, state });
    }
    return snapshots;
  } catch {
    return [];
  }
}

export function saveSnapshots(snapshots: Snapshot[]): boolean {
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(snapshots));
    return true;
  } catch {
    return false;
  }
}

export function stateToJson(state: WorkbenchState): string {
  return JSON.stringify(state, null, 2);
}

export function stateFromJson(text: string): WorkbenchState {
  const parsed: unknown = JSON.parse(text);
  const normalized = normalizeWorkbenchState(parsed);
  if (!normalized) throw new Error('备份文件格式不兼容（需要本工作台导出的 JSON 数据）');
  return normalized;
}

export function resetLocalStateForTests(): void {
  localStorage.removeItem(STATE_KEY);
  localStorage.removeItem(SNAPSHOTS_KEY);
}

export function initialOrSeedState(): WorkbenchState {
  return loadWorkbenchState() ?? createSeedState();
}

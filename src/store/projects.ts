import { PROJECT_CONFIG } from '../config/project';
import { HAS_COMPLETE_LOCAL_SEEDS } from '../domain/seed';
import {
  DEMO_PROJECT_ID,
  FOLDER_SYNC_KEY,
  LEGACY_PROJECT_ID,
  PROJECTS_KEY,
  PROJECT_ID_PATTERN,
  SNAPSHOTS_KEY,
  STATE_KEY,
  folderSyncKeyForProject,
  snapshotsKeyForProject,
  stateKeyForProject,
} from './projectKeys';

export type ProjectKind = 'local' | 'demo' | 'custom';
export type ProjectInitial = 'local' | 'demo' | 'blank';

export interface ProjectProfile {
  id: string;
  name: string;
  subtitle: string;
  kind: ProjectKind;
  /** 决定重置初始数据时读取哪个模板；磁盘同步的永远是当前浏览器状态。 */
  initial: ProjectInitial;
  w1Anchor: string;
  reportAudience: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRegistry {
  version: 1;
  activeProjectId: string;
  projects: ProjectProfile[];
}

export interface ProjectSettingsInput {
  name: string;
  subtitle: string;
  w1Anchor: string;
  reportAudience: string;
}

export interface NewProjectInput extends ProjectSettingsInput {
  template: 'blank' | 'demo';
}

export type ProjectMutationResult =
  | { ok: true; project: ProjectProfile }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function validIso(value: unknown): string {
  return typeof value === 'string' && value && !Number.isNaN(Date.parse(value)) ? value : new Date().toISOString();
}

export function isValidW1Anchor(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function builtinDemo(now: string): ProjectProfile {
  return {
    id: DEMO_PROJECT_ID,
    name: '演示项目',
    subtitle: '虚构示例 · 可自由体验',
    kind: 'demo',
    initial: 'demo',
    w1Anchor: '2026-09-07',
    reportAudience: '各位同事，项目',
    createdAt: now,
    updatedAt: now,
  };
}

function builtinLocal(now: string): ProjectProfile {
  return {
    id: LEGACY_PROJECT_ID,
    name: PROJECT_CONFIG.name,
    subtitle: PROJECT_CONFIG.subtitle,
    kind: 'local',
    initial: 'local',
    w1Anchor: PROJECT_CONFIG.w1Anchor,
    reportAudience: PROJECT_CONFIG.reportAudience,
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultProjectRegistry(now = new Date(), hasLocalSeeds = HAS_COMPLETE_LOCAL_SEEDS): ProjectRegistry {
  const stamp = now.toISOString();
  const demo = builtinDemo(stamp);
  const projects = hasLocalSeeds ? [builtinLocal(stamp), demo] : [demo];
  return { version: 1, activeProjectId: projects[0].id, projects };
}

function normalizeProfile(value: unknown): ProjectProfile | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  if (!PROJECT_ID_PATTERN.test(id)) return null;
  const name = text(value.name);
  if (!name || name.length > 48) return null;
  const kind: ProjectKind = id === DEMO_PROJECT_ID ? 'demo' : value.kind === 'local' || value.kind === 'custom' ? value.kind : 'custom';
  const initial: ProjectInitial = kind === 'demo' ? 'demo' : kind === 'local' ? 'local' : value.initial === 'demo' ? 'demo' : 'blank';
  const anchor = text(value.w1Anchor);
  return {
    id,
    name,
    subtitle: text(value.subtitle).slice(0, 96),
    kind,
    initial,
    w1Anchor: isValidW1Anchor(anchor) ? anchor : kind === 'demo' ? '2026-09-07' : PROJECT_CONFIG.w1Anchor,
    reportAudience: text(value.reportAudience).slice(0, 80) || '各位同事，项目',
    createdAt: validIso(value.createdAt),
    updatedAt: validIso(value.updatedAt),
  };
}

/** 对损坏/旧版注册表做容错归一；演示项目是始终存在的公共样板。 */
export function normalizeProjectRegistry(value: unknown): ProjectRegistry | null {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.projects)) return null;
  const projects: ProjectProfile[] = [];
  for (const raw of value.projects) {
    const profile = normalizeProfile(raw);
    if (profile && !projects.some((item) => item.id === profile.id)) projects.push(profile);
  }
  if (!projects.some((item) => item.id === DEMO_PROJECT_ID)) {
    projects.push(builtinDemo(new Date().toISOString()));
  }
  if (!projects.length) return null;
  const requested = text(value.activeProjectId);
  const activeProjectId = projects.some((item) => item.id === requested) ? requested : projects[0].id;
  return { version: 1, activeProjectId, projects };
}

export function loadProjectRegistry(): ProjectRegistry | null {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    return raw ? normalizeProjectRegistry(JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export function saveProjectRegistry(registry: ProjectRegistry): boolean {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(registry));
    return true;
  } catch {
    return false;
  }
}

/**
 * 公开仓库没有 local 种子时，把旧版单项目浏览器数据搬到内置演示项目的命名空间。
 * 只操作浏览器 localStorage 的副本，不改动任何源文件；本机真实数据模式不执行搬迁。
 */
function migrateLegacyBrowserDataToDemo(): void {
  if (HAS_COMPLETE_LOCAL_SEEDS) return;
  const pairs: Array<[string, string]> = [
    [STATE_KEY, stateKeyForProject(DEMO_PROJECT_ID)],
    [SNAPSHOTS_KEY, snapshotsKeyForProject(DEMO_PROJECT_ID)],
    [FOLDER_SYNC_KEY, folderSyncKeyForProject(DEMO_PROJECT_ID)],
  ];
  try {
    for (const [from, to] of pairs) {
      const oldValue = localStorage.getItem(from);
      if (oldValue && !localStorage.getItem(to)) localStorage.setItem(to, oldValue);
    }
  } catch {
    // 存储不可用时仍返回默认注册表，具体保存失败会在工作台内提示。
  }
}

export function initializeProjectRegistry(): ProjectRegistry {
  const existing = loadProjectRegistry();
  if (existing) return existing;
  migrateLegacyBrowserDataToDemo();
  const registry = createDefaultProjectRegistry();
  saveProjectRegistry(registry);
  return registry;
}

function readSettings(input: ProjectSettingsInput): ProjectSettingsInput {
  const name = text(input.name);
  const subtitle = text(input.subtitle);
  const w1Anchor = text(input.w1Anchor);
  const reportAudience = text(input.reportAudience);
  if (!name) throw new Error('请输入项目名称');
  if (name.length > 48) throw new Error('项目名称请控制在 48 个字以内');
  if (subtitle.length > 96) throw new Error('项目副标题请控制在 96 个字以内');
  if (!isValidW1Anchor(w1Anchor)) throw new Error('W1 基准日应为有效日期（YYYY-MM-DD）');
  if (reportAudience.length > 80) throw new Error('汇报对象称呼请控制在 80 个字以内');
  return { name, subtitle, w1Anchor, reportAudience: reportAudience || '各位同事，项目' };
}

function nextProjectId(existing: ProjectProfile[], now: Date): string {
  const stamp = now.getTime().toString(36);
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const suffix = Math.random().toString(36).slice(2, 6);
    const id = `p-${stamp}-${suffix}`;
    if (PROJECT_ID_PATTERN.test(id) && !existing.some((item) => item.id === id)) return id;
  }
  return `p-${now.getTime().toString(36)}-${existing.length.toString(36)}`;
}

export function createCustomProject(input: NewProjectInput, existing: ProjectProfile[], now = new Date()): ProjectProfile {
  if (input.template !== 'blank' && input.template !== 'demo') throw new Error('请选择有效的初始模板');
  const fields = readSettings(input);
  const stamp = now.toISOString();
  return {
    ...fields,
    id: nextProjectId(existing, now),
    kind: 'custom',
    initial: input.template === 'demo' ? 'demo' : 'blank',
    createdAt: stamp,
    updatedAt: stamp,
  };
}

export function applyProjectFields(profile: ProjectProfile, input: ProjectSettingsInput, now = new Date()): ProjectProfile {
  return { ...profile, ...readSettings(input), updatedAt: now.toISOString() };
}

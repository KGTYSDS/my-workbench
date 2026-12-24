import { parseWorkbench } from './markdown';
import { SOURCE_FILES, type MarkdownFiles, type SourceFileName, type WorkbenchState } from './model';

type RawSeedModules = Record<string, string>;

// 公开仓库只提交 seed/demo 下的虚构示例。seed/local 是供本机选用的扩展位置，
// 已被 .gitignore 忽略；缺失或文件不全时自动回退到示例数据。
const localModules = import.meta.glob('../seed/local/*.md', { query: '?raw', import: 'default', eager: true }) as RawSeedModules;
const demoModules = import.meta.glob('../seed/demo/*.md', { query: '?raw', import: 'default', eager: true }) as RawSeedModules;

function toSeedFiles(modules: RawSeedModules): Partial<MarkdownFiles> {
  const files: Partial<MarkdownFiles> = {};
  for (const [modulePath, content] of Object.entries(modules)) {
    const name = modulePath.split('/').pop() as SourceFileName | undefined;
    if (name && (SOURCE_FILES as readonly string[]).includes(name)) files[name] = content;
  }
  return files;
}

const forcedDemo = import.meta.env.VITE_FORCE_DEMO_SEED === '1';
const localFiles = toSeedFiles(localModules);
const hasCompleteLocalSeeds = !forcedDemo && SOURCE_FILES.every((name) => Boolean(localFiles[name]));
const selectedFiles = hasCompleteLocalSeeds ? localFiles : toSeedFiles(demoModules);

/** 构建时由 Vite 内联的初始数据快照：本机完整数据优先，否则使用公开示例。 */
export const SEED_FILES = Object.fromEntries(SOURCE_FILES.map((name) => [name, selectedFiles[name] ?? ''])) as MarkdownFiles;

export function cloneState<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createSeedState(now = new Date()): WorkbenchState {
  const state = parseWorkbench(SEED_FILES);
  state.meta = { updatedAt: now.toISOString(), seededAt: now.toISOString() };
  return state;
}

import type { WorkbenchState } from '../domain/model';
import { FOLDER_SYNC_KEY, LEGACY_PROJECT_ID, folderSyncKeyForProject } from './projectKeys';

/** 只记录“上次成功对齐磁盘时的版本”，不是业务数据副本，也不进入 JSON/Markdown 备份。 */
export { FOLDER_SYNC_KEY };

export type FolderSyncOperation = 'read' | 'write';
export type DiskSyncStatus = 'unwritten' | 'pending' | 'synced';

export interface FolderSyncRecord {
  lastSyncedAt: string;
  digest: string;
  operation: FolderSyncOperation;
  folderName: string;
  fileCount: number;
  backupDir?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 键排序后的稳定序列化。用于比较“当前业务状态”和“上次对齐磁盘的状态”，
 * 不依赖对象字段的插入顺序，也不修改持久化的业务数据。
 */
function canonicalText(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalText).join(',')}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalText(object[key])}`).join(',')}}`;
}

/** 64 位内容指纹（两个 32 位 FNV 变体拼接），仅用于本地变更检测，不用于安全校验。 */
export function folderStateDigest(state: WorkbenchState): string {
  const text = canonicalText(state);
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
    second ^= second >>> 13;
  }
  return `${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`;
}

export function diskSyncStatus(state: WorkbenchState, record: FolderSyncRecord | null): DiskSyncStatus {
  if (!record) return 'unwritten';
  return folderStateDigest(state) === record.digest ? 'synced' : 'pending';
}

export function normalizeFolderSyncRecord(value: unknown): FolderSyncRecord | null {
  if (!isRecord(value)) return null;
  if (typeof value.lastSyncedAt !== 'string' || !value.lastSyncedAt || Number.isNaN(Date.parse(value.lastSyncedAt))) return null;
  if (typeof value.digest !== 'string' || !/^[0-9a-f]{16}$/.test(value.digest)) return null;
  if (value.operation !== 'read' && value.operation !== 'write') return null;
  if (typeof value.folderName !== 'string' || typeof value.fileCount !== 'number' || !Number.isInteger(value.fileCount) || value.fileCount < 1) return null;
  return {
    lastSyncedAt: value.lastSyncedAt,
    digest: value.digest,
    operation: value.operation,
    folderName: value.folderName,
    fileCount: value.fileCount,
    ...(typeof value.backupDir === 'string' && value.backupDir ? { backupDir: value.backupDir } : {}),
  };
}

export function loadFolderSyncRecord(projectId = LEGACY_PROJECT_ID): FolderSyncRecord | null {
  try {
    const raw = localStorage.getItem(folderSyncKeyForProject(projectId));
    return raw ? normalizeFolderSyncRecord(JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export function saveFolderSyncRecord(record: FolderSyncRecord, projectId = LEGACY_PROJECT_ID): boolean {
  try {
    localStorage.setItem(folderSyncKeyForProject(projectId), JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

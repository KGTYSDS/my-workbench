import { timestampSlug } from '../domain/dates';
import { normalizeImportedFiles } from '../domain/markdown';
import { SOURCE_FILES, type MarkdownFiles } from '../domain/model';
import { LEGACY_FOLDER_HANDLE_KEY } from '../store/projectKeys';

const DB_NAME = 'project-workbench-filesystem';
const STORE_NAME = 'handles';

export function supportsFolderSync(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

function isNotFound(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError');
}

export async function pickDataFolder(): Promise<FileSystemDirectoryHandle> {
  if (!window.showDirectoryPicker) throw new Error('当前浏览器不支持文件夹读写。请使用最新版 Chrome 或 Edge，或通过「导入 Markdown 文件」读取。');
  return window.showDirectoryPicker({ id: 'project-workbench-data', mode: 'readwrite' });
}

export async function readMarkdownFolder(handle: FileSystemDirectoryHandle): Promise<MarkdownFiles> {
  const result: Partial<MarkdownFiles> = {};
  const missing: string[] = [];
  for (const name of SOURCE_FILES) {
    try {
      const fileHandle = await handle.getFileHandle(name);
      const file = await fileHandle.getFile();
      result[name] = await file.text();
    } catch (error) {
      if (isNotFound(error)) missing.push(name);
      else throw error;
    }
  }
  if (missing.length) {
    throw new Error(`所选文件夹缺少：${missing.join('、')}。请选择包含 ${SOURCE_FILES.length} 个 Markdown 文件（01–08，含问题登记）的「数据」文件夹。`);
  }
  return result as MarkdownFiles;
}

export async function readMarkdownFileList(files: ArrayLike<File>): Promise<MarkdownFiles> {
  const found: Record<string, string> = {};
  for (const file of Array.from(files)) {
    if (!file.name.toLowerCase().endsWith('.md')) continue;
    found[file.name] = await file.text();
  }
  return normalizeImportedFiles(found);
}

async function ensureReadWrite(handle: FileSystemDirectoryHandle): Promise<void> {
  const descriptor = { mode: 'readwrite' as const };
  let permission: PermissionState = 'granted';
  if (handle.queryPermission) permission = await handle.queryPermission(descriptor);
  if (permission !== 'granted' && handle.requestPermission) permission = await handle.requestPermission(descriptor);
  if (permission !== 'granted') throw new Error('没有获得该文件夹的写入权限，请重新选择文件夹并允许编辑');
}

async function writeOne(directory: FileSystemDirectoryHandle, name: string, text: string): Promise<void> {
  const handle = await directory.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

/**
 * 把全部 Markdown（含 08 问题登记）写回用户明确授权的本地文件夹。
 * 写入前在所选目录创建 _前端同步备份_<时间戳>/，保留原有内容；浏览器无法获知项目根目录，因此备份在数据目录内。
 */
export async function writeMarkdownFolder(handle: FileSystemDirectoryHandle, files: MarkdownFiles): Promise<{ backupDir: string; written: string[] }> {
  await ensureReadWrite(handle);
  const backupDir = `_前端同步备份_${timestampSlug()}`;
  let backupHandle: FileSystemDirectoryHandle | null = null;
  try {
    backupHandle = await handle.getDirectoryHandle(backupDir, { create: true });
  } catch {
    backupHandle = null;
  }
  if (backupHandle) {
    for (const name of SOURCE_FILES) {
      try {
        const existing = await handle.getFileHandle(name);
        const text = await (await existing.getFile()).text();
        await writeOne(backupHandle, name, text);
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    }
  }
  for (const name of SOURCE_FILES) await writeOne(handle, name, files[name]);
  return { backupDir, written: [...SOURCE_FILES] };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function rememberDirectoryHandle(handle: FileSystemDirectoryHandle, storageKey = LEGACY_FOLDER_HANDLE_KEY): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, storageKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // File System Access API 在部分浏览器为实验特性；记住句柄失败不影响本次使用。
  }
}

export async function recallDirectoryHandle(storageKey = LEGACY_FOLDER_HANDLE_KEY): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDb();
    const handle = await new Promise<FileSystemDirectoryHandle | null>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(storageKey);
      request.onsuccess = () => resolve((request.result as FileSystemDirectoryHandle | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function forgetDirectoryHandle(storageKey = LEGACY_FOLDER_HANDLE_KEY): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(storageKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // 忽略：仅清理可选的文件夹句柄
  }
}

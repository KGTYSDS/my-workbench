import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Snapshot, WorkbenchState } from '../domain/model';
import { cloneState, createSeedState } from '../domain/seed';
import { workbenchReducer, type WorkbenchAction } from './reducer';
import {
  initialOrSeedState,
  loadSnapshots,
  MAX_SNAPSHOTS,
  normalizeWorkbenchState,
  saveSnapshots,
  saveWorkbenchState,
  STATE_KEY,
  stateFromJson,
  stateToJson,
} from './storage';
import {
  FOLDER_SYNC_KEY,
  folderStateDigest,
  loadFolderSyncRecord,
  saveFolderSyncRecord,
  type FolderSyncOperation,
  type FolderSyncRecord,
} from './folderSyncStatus';

type ToastKind = 'success' | 'info' | 'error';
interface ToastMessage {
  id: number;
  text: string;
  kind: ToastKind;
}

interface WorkbenchContextValue {
  state: WorkbenchState;
  dispatch: React.Dispatch<WorkbenchAction>;
  savedAt: string;
  storageBytes: number;
  persistenceError: string;
  snapshots: Snapshot[];
  toast: ToastMessage | null;
  notify: (text: string, kind?: ToastKind) => void;
  createSnapshot: (label?: string) => void;
  restoreSnapshot: (id: string) => void;
  replaceWithBackup: (next: WorkbenchState, label: string) => void;
  resetToSeed: () => void;
  exportJson: () => string;
  importJson: (text: string) => void;
  /** 上次浏览器与本地文件夹成功对齐时的版本；仅作变更检测，不代替业务数据。 */
  folderSync: FolderSyncRecord | null;
  /** 写回或从文件夹读取成功后调用，以实际写入/读取的那份状态作为新的磁盘基线。 */
  markFolderSynced: (source: WorkbenchState, info: { operation: FolderSyncOperation; folderName: string; fileCount: number; backupDir?: string }) => void;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

function snapshotLabelTime(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(workbenchReducer, undefined, initialOrSeedState);
  const [savedAt, setSavedAt] = useState(state.meta.updatedAt);
  const [storageBytes, setStorageBytes] = useState(0);
  const [persistenceError, setPersistenceError] = useState('');
  const [snapshots, setSnapshots] = useState<Snapshot[]>(() => loadSnapshots());
  const [folderSync, setFolderSync] = useState<FolderSyncRecord | null>(() => loadFolderSyncRecord());
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastSeq = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((text: string, kind: ToastKind = 'success') => {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, text, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    const ok = saveWorkbenchState(state);
    if (ok) {
      setSavedAt(new Date().toISOString());
      setPersistenceError('');
      setStorageBytes(new Blob([JSON.stringify(state)]).size);
    } else {
      setPersistenceError('浏览器本地存储不可用或容量不足，当前修改可能无法保留。请立即导出 JSON 备份。');
    }
  }, [state]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === FOLDER_SYNC_KEY) {
        setFolderSync(loadFolderSyncRecord());
        return;
      }
      if (event.key !== STATE_KEY || !event.newValue) return;
      try {
        const next = normalizeWorkbenchState(JSON.parse(event.newValue));
        if (next) dispatch({ type: 'state/hydrate', state: next });
      } catch {
        // 忽略其他标签页写入的半成品数据
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const rememberSnapshot = useCallback((source: WorkbenchState, label: string): Snapshot[] => {
    const now = new Date();
    const snapshot: Snapshot = {
      id: `${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
      label,
      createdAt: now.toISOString(),
      state: cloneState(source),
    };
    const next = [snapshot, ...loadSnapshots()].slice(0, MAX_SNAPSHOTS);
    if (!saveSnapshots(next)) notify('快照未能写入：本地存储容量不足', 'error');
    setSnapshots(next);
    return next;
  }, [notify]);

  const createSnapshot = useCallback((label = '手动快照') => {
    rememberSnapshot(state, label);
    notify(`已保存快照：${snapshotLabelTime(new Date())}`);
  }, [notify, rememberSnapshot, state]);

  const restoreSnapshot = useCallback((id: string) => {
    const snap = loadSnapshots().find((s) => s.id === id);
    if (!snap) {
      notify('找不到该快照', 'error');
      return;
    }
    rememberSnapshot(state, '恢复快照前自动备份');
    dispatch({ type: 'state/replace', state: cloneState(snap.state) });
    notify('已恢复到所选快照');
  }, [notify, rememberSnapshot, state]);

  const replaceWithBackup = useCallback((next: WorkbenchState, label: string) => {
    rememberSnapshot(state, label);
    dispatch({ type: 'state/replace', state: cloneState(next) });
  }, [rememberSnapshot, state]);

  const resetToSeed = useCallback(() => {
    replaceWithBackup(createSeedState(), '重置为初始数据前自动备份');
    notify('已恢复为随项目提供的初始数据');
  }, [notify, replaceWithBackup]);

  const exportJson = useCallback(() => stateToJson(state), [state]);

  const importJson = useCallback((text: string) => {
    const next = stateFromJson(text);
    replaceWithBackup(next, '导入 JSON 前自动备份');
    notify(`已导入备份：${next.tasks.length} 条任务、${next.risks.length} 条风险、${next.issues.length} 条问题`);
  }, [notify, replaceWithBackup]);

  const markFolderSynced = useCallback<WorkbenchContextValue['markFolderSynced']>((source, info) => {
    const record: FolderSyncRecord = {
      ...info,
      digest: folderStateDigest(source),
      lastSyncedAt: new Date().toISOString(),
    };
    // 即使 localStorage 写满，也在本次会话内保留正确状态；失败本身会由持久化错误提示。
    saveFolderSyncRecord(record);
    setFolderSync(record);
  }, []);

  const value = useMemo<WorkbenchContextValue>(() => ({
    state,
    dispatch,
    savedAt,
    storageBytes,
    persistenceError,
    snapshots,
    toast,
    notify,
    createSnapshot,
    restoreSnapshot,
    replaceWithBackup,
    resetToSeed,
    exportJson,
    importJson,
    folderSync,
    markFolderSynced,
  }), [state, savedAt, storageBytes, persistenceError, snapshots, toast, notify, createSnapshot, restoreSnapshot, replaceWithBackup, resetToSeed, exportJson, importJson, folderSync, markFolderSynced]);

  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
}

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench 必须在 WorkbenchProvider 内使用');
  return ctx;
}

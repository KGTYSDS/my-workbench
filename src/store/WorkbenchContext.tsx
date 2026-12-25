import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Snapshot, WorkbenchState } from '../domain/model';
import { cloneState, createDemoSeedState, createEmptyState, createSeedState } from '../domain/seed';
import { forgetDirectoryHandle } from '../lib/folderSync';
import { workbenchReducer, type WorkbenchAction } from './reducer';
import {
  MAX_SNAPSHOTS,
  clearProjectStorage,
  loadSnapshots,
  loadWorkbenchState,
  saveSnapshots,
  saveWorkbenchState,
  stateFromJson,
  stateToJson,
} from './storage';
import {
  folderSyncKeyForProject,
  folderHandleKeyForProject,
  DEMO_PROJECT_ID,
  PROJECTS_KEY,
  stateKeyForProject,
} from './projectKeys';
import {
  folderStateDigest,
  loadFolderSyncRecord,
  saveFolderSyncRecord,
  type FolderSyncOperation,
  type FolderSyncRecord,
} from './folderSyncStatus';
import {
  applyProjectFields,
  createCustomProject,
  initializeProjectRegistry,
  normalizeProjectRegistry,
  saveProjectRegistry,
  type NewProjectInput,
  type ProjectMutationResult,
  type ProjectProfile,
  type ProjectRegistry,
  type ProjectSettingsInput,
} from './projects';

type ToastKind = 'success' | 'info' | 'error';
interface ToastMessage {
  id: number;
  text: string;
  kind: ToastKind;
}

interface ProjectOperations {
  switchProject: (id: string) => boolean;
  createProject: (input: NewProjectInput) => ProjectMutationResult;
  updateProject: (input: ProjectSettingsInput) => ProjectMutationResult;
  deleteProject: (id: string) => { ok: true } | { ok: false; error: string };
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
  /** 当前项目及其口径；切换项目后所有视图随运行实例一起重建。 */
  project: ProjectProfile;
  projects: ProjectProfile[];
  switchProject: ProjectOperations['switchProject'];
  createProject: ProjectOperations['createProject'];
  updateProject: ProjectOperations['updateProject'];
  deleteProject: ProjectOperations['deleteProject'];
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

function snapshotLabelTime(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}

export function createInitialStateForProject(project: ProjectProfile, now = new Date()): WorkbenchState {
  if (project.initial === 'local') return createSeedState(now);
  if (project.initial === 'demo') return createDemoSeedState(now);
  return createEmptyState(now);
}

/**
 * 外层管理项目注册表；内层以 active id 为 key 整体重挂载。
 * 因此每个项目只读取自己的 state / snapshots / folderSync，切换时旧项目的保存 effect 不会写进新项目。
 */
export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const [registry, setRegistry] = useState<ProjectRegistry>(() => initializeProjectRegistry());
  const registryRef = useRef(registry);
  registryRef.current = registry;

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== PROJECTS_KEY || !event.newValue) return;
      try {
        const next = normalizeProjectRegistry(JSON.parse(event.newValue) as unknown);
        if (next) {
          registryRef.current = next;
          setRegistry(next);
        }
      } catch {
        // 忽略其他标签页写入的半成品注册表
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const commitRegistry = useCallback((next: ProjectRegistry): boolean => {
    if (!saveProjectRegistry(next)) return false;
    registryRef.current = next;
    setRegistry(next);
    return true;
  }, []);

  const switchProject = useCallback((id: string): boolean => {
    const current = registryRef.current;
    if (!current.projects.some((item) => item.id === id)) return false;
    if (current.activeProjectId === id) return true;
    return commitRegistry({ ...current, activeProjectId: id });
  }, [commitRegistry]);

  const createProject = useCallback((input: NewProjectInput): ProjectMutationResult => {
    const current = registryRef.current;
    let profile: ProjectProfile;
    try {
      profile = createCustomProject(input, current.projects);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '项目信息有误，请检查后重试' };
    }
    const next: ProjectRegistry = { ...current, activeProjectId: profile.id, projects: [...current.projects, profile] };
    if (!commitRegistry(next)) return { ok: false, error: '浏览器本地存储不可用或容量不足，未能创建项目' };
    return { ok: true, project: profile };
  }, [commitRegistry]);

  const updateProject = useCallback((input: ProjectSettingsInput): ProjectMutationResult => {
    const current = registryRef.current;
    const existing = current.projects.find((item) => item.id === current.activeProjectId);
    if (!existing) return { ok: false, error: '找不到当前项目，请刷新页面后重试' };
    let updated: ProjectProfile;
    try {
      updated = applyProjectFields(existing, input);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '项目信息有误，请检查后重试' };
    }
    const next: ProjectRegistry = { ...current, projects: current.projects.map((item) => (item.id === updated.id ? updated : item)) };
    if (!commitRegistry(next)) return { ok: false, error: '浏览器本地存储不可用或容量不足，未能保存项目设置' };
    return { ok: true, project: updated };
  }, [commitRegistry]);

  const deleteProject = useCallback((id: string): { ok: true } | { ok: false; error: string } => {
    const current = registryRef.current;
    const target = current.projects.find((item) => item.id === id);
    if (!target) return { ok: false, error: '找不到要删除的项目' };
    if (target.kind !== 'custom') return { ok: false, error: '内置的本机项目与演示项目不可删除' };
    const remaining = current.projects.filter((item) => item.id !== id);
    if (!remaining.length) return { ok: false, error: '至少需要保留一个项目' };
    const fallback = remaining.find((item) => item.id === DEMO_PROJECT_ID) ?? remaining[0];
    const next: ProjectRegistry = {
      ...current,
      activeProjectId: current.activeProjectId === id ? fallback.id : current.activeProjectId,
      projects: remaining,
    };
    if (!commitRegistry(next)) return { ok: false, error: '浏览器本地存储不可用，未能删除项目' };
    clearProjectStorage(id);
    void forgetDirectoryHandle(folderHandleKeyForProject(id)).catch(() => undefined);
    return { ok: true };
  }, [commitRegistry]);

  const operations = useMemo<ProjectOperations>(() => ({ switchProject, createProject, updateProject, deleteProject }), [switchProject, createProject, updateProject, deleteProject]);
  const activeProject = registry.projects.find((item) => item.id === registry.activeProjectId) ?? registry.projects[0];

  return (
    <WorkbenchRuntime key={activeProject.id} activeProject={activeProject} registry={registry} operations={operations}>
      {children}
    </WorkbenchRuntime>
  );
}

function WorkbenchRuntime({
  activeProject,
  registry,
  operations,
  children,
}: {
  activeProject: ProjectProfile;
  registry: ProjectRegistry;
  operations: ProjectOperations;
  children: ReactNode;
}) {
  const projectId = activeProject.id;
  const [state, dispatch] = useReducer(workbenchReducer, undefined, () => loadWorkbenchState(projectId) ?? createInitialStateForProject(activeProject));
  const [savedAt, setSavedAt] = useState(state.meta.updatedAt);
  const [storageBytes, setStorageBytes] = useState(0);
  const [persistenceError, setPersistenceError] = useState('');
  const [snapshots, setSnapshots] = useState<Snapshot[]>(() => loadSnapshots(projectId));
  const [folderSync, setFolderSync] = useState<FolderSyncRecord | null>(() => loadFolderSyncRecord(projectId));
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
    const ok = saveWorkbenchState(state, projectId);
    if (ok) {
      setSavedAt(new Date().toISOString());
      setPersistenceError('');
      setStorageBytes(new Blob([JSON.stringify(state)]).size);
    } else {
      setPersistenceError(`浏览器本地存储不可用或容量不足，项目「${activeProject.name}」的当前修改可能无法保留。请立即导出 JSON 备份。`);
    }
  }, [state, projectId, activeProject.name]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === folderSyncKeyForProject(projectId)) {
        setFolderSync(loadFolderSyncRecord(projectId));
        return;
      }
      if (event.key !== stateKeyForProject(projectId) || !event.newValue) return;
      const next = loadWorkbenchState(projectId);
      if (next) dispatch({ type: 'state/hydrate', state: next });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [projectId]);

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
    const next = [snapshot, ...loadSnapshots(projectId)].slice(0, MAX_SNAPSHOTS);
    if (!saveSnapshots(next, projectId)) notify('快照未能写入：本地存储容量不足', 'error');
    setSnapshots(next);
    return next;
  }, [notify, projectId]);

  const createSnapshot = useCallback((label = '手动快照') => {
    rememberSnapshot(state, label);
    notify(`已保存快照：${snapshotLabelTime(new Date())}`);
  }, [notify, rememberSnapshot, state]);

  const restoreSnapshot = useCallback((id: string) => {
    const snap = loadSnapshots(projectId).find((s) => s.id === id);
    if (!snap) {
      notify('找不到该快照', 'error');
      return;
    }
    rememberSnapshot(state, '恢复快照前自动备份');
    dispatch({ type: 'state/replace', state: cloneState(snap.state) });
    notify('已恢复到所选快照');
  }, [notify, projectId, rememberSnapshot, state]);

  const replaceWithBackup = useCallback((next: WorkbenchState, label: string) => {
    rememberSnapshot(state, label);
    dispatch({ type: 'state/replace', state: cloneState(next) });
  }, [rememberSnapshot, state]);

  const resetToSeed = useCallback(() => {
    replaceWithBackup(createInitialStateForProject(activeProject), '重置为初始数据前自动备份');
    notify(activeProject.initial === 'blank' ? '已恢复为空白的初始项目' : '已恢复为随项目提供的初始数据');
  }, [activeProject, notify, replaceWithBackup]);

  const exportJson = useCallback(() => stateToJson(state), [state]);

  const importJson = useCallback((text: string) => {
    const next = stateFromJson(text, projectId);
    replaceWithBackup(next, '导入 JSON 前自动备份');
    notify(`已导入备份：${next.tasks.length} 条任务、${next.risks.length} 条风险、${next.issues.length} 条问题`);
  }, [notify, projectId, replaceWithBackup]);

  const markFolderSynced = useCallback<WorkbenchContextValue['markFolderSynced']>((source, info) => {
    const record: FolderSyncRecord = {
      ...info,
      digest: folderStateDigest(source),
      lastSyncedAt: new Date().toISOString(),
    };
    // 即使 localStorage 写满，也在本次会话内保留正确状态；失败本身会由持久化错误提示。
    saveFolderSyncRecord(record, projectId);
    setFolderSync(record);
  }, [projectId]);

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
    project: activeProject,
    projects: registry.projects,
    switchProject: operations.switchProject,
    createProject: operations.createProject,
    updateProject: operations.updateProject,
    deleteProject: operations.deleteProject,
  }), [state, savedAt, storageBytes, persistenceError, snapshots, toast, notify, createSnapshot, restoreSnapshot, replaceWithBackup, resetToSeed, exportJson, importJson, folderSync, markFolderSynced, activeProject, registry.projects, operations]);

  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
}

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench 必须在 WorkbenchProvider 内使用');
  return ctx;
}

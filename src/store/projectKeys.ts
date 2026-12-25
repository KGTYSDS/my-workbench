/**
 * 浏览器端的项目数据边界。
 *
 * 主项目沿用工作台最初的键，升级后无需搬迁本机已有台账；
 * 演示项目与自建项目一律使用独立命名空间，互不覆盖，也不进入源码种子目录。
 */
export const PROJECTS_KEY = 'project-workbench.react.projects.v1';
export const LEGACY_PROJECT_ID = 'main';
export const DEMO_PROJECT_ID = 'demo';
export const PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/i;

export const STATE_KEY = 'project-workbench.react.state.v1';
export const SNAPSHOTS_KEY = 'project-workbench.react.snapshots.v1';
export const FOLDER_SYNC_KEY = 'project-workbench.react.folder-sync.v1';
export const LEGACY_FOLDER_HANDLE_KEY = 'data-folder';

export function scopedKey(base: string, projectId: string): string {
  return projectId === LEGACY_PROJECT_ID ? base : `${base}.project.${projectId}`;
}

export function stateKeyForProject(projectId: string): string {
  return scopedKey(STATE_KEY, projectId);
}

export function snapshotsKeyForProject(projectId: string): string {
  return scopedKey(SNAPSHOTS_KEY, projectId);
}

export function folderSyncKeyForProject(projectId: string): string {
  return scopedKey(FOLDER_SYNC_KEY, projectId);
}

export function folderHandleKeyForProject(projectId: string): string {
  return projectId === LEGACY_PROJECT_ID ? LEGACY_FOLDER_HANDLE_KEY : `${LEGACY_FOLDER_HANDLE_KEY}:${projectId}`;
}

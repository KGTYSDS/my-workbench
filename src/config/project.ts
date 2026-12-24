function readEnv(value: string | undefined, fallback: string): string {
  const text = value?.trim();
  return text || fallback;
}

function readAnchor(value: string | undefined, fallback: string): string {
  const text = value?.trim() ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return fallback;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? text : fallback;
}

/**
 * 工作台外观与口径配置。
 *
 * 仓库默认值面向匿名演示；本机可通过 `.env.local` 覆盖，不需要修改源码。
 * `.env.local` 已列入 .gitignore，不要将真实项目配置提交到公开仓库。
 */
export const PROJECT_CONFIG = {
  name: readEnv(import.meta.env.VITE_PROJECT_NAME, '项目工作台'),
  subtitle: readEnv(import.meta.env.VITE_PROJECT_SUBTITLE, '交付管理 · 本地优先'),
  /** 甘特图 W0 的周一日期，格式 YYYY-MM-DD。 */
  w1Anchor: readAnchor(import.meta.env.VITE_W1_ANCHOR, '2026-09-07'),
  /** 周报开头称呼，例如“各位同事，项目”。 */
  reportAudience: readEnv(import.meta.env.VITE_REPORT_AUDIENCE, '各位同事，项目'),
} as const;

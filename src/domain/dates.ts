import { PROJECT_CONFIG } from '../config/project';

const DAY = 86_400_000;

export function parseLocalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShort(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${formatISO(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 用于过程记录时间戳：YYYY-MM-DD HH:mm（本地时区）。 */
export function formatProgressStamp(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${formatISO(date)} ${p(date.getHours())}:${p(date.getMinutes())}`;
}

export function diffDays(a: Date, b: Date): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / DAY);
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

const [anchorYear, anchorMonth, anchorDay] = PROJECT_CONFIG.w1Anchor.split('-').map(Number);

/** W1 基准日由 VITE_W1_ANCHOR 配置；第 n 周对应 基准日 + n × 7 天。 */
export function weekDate(week: number): Date {
  return addDays(new Date(anchorYear, anchorMonth - 1, anchorDay), week * 7);
}

export function timestampSlug(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

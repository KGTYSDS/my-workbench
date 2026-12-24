import type { ReactNode } from 'react';
import type { Health } from '../domain/derive';
import { cx } from '../lib/cx';

type Tone = 'green' | 'red' | 'amber' | 'blue' | 'slate' | 'violet';

export function Badge({ children, tone = 'slate', dot = false }: { children: ReactNode; tone?: Tone; dot?: boolean }) {
  return <span className={cx('badge', `badge-${tone}`)}>{dot && <i />}{children}</span>;
}

export function HealthBadge({ health }: { health: Health | string }) {
  const map: Record<string, Tone> = {
    已完成: 'green',
    执行延期: 'red',
    执行滞后: 'amber',
    基线已延: 'amber',
    正常: 'green',
    待定: 'blue',
    已取消: 'slate',
  };
  return <Badge tone={map[health] ?? 'slate'} dot>{health}</Badge>;
}

export function RiskBadge({ level }: { level: string }) {
  const tone: Tone = level === '高' ? 'red' : level === '中高' ? 'amber' : level === '中' ? 'blue' : 'green';
  return <Badge tone={tone}>{level}</Badge>;
}

export function SeverityBadge({ severity }: { severity: string }) {
  const tone: Tone = severity === '高' ? 'red' : severity === '中' ? 'amber' : 'green';
  return <Badge tone={tone}>{severity}严重度</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  const tone: Tone = status === '已完成' || status === '已关闭' || status === '已解决' || status === '已达成' || status === '已定'
    ? 'green'
    : status === '进行中' || status === '处理中' || status === '待验证'
      ? 'blue'
      : status === '待处理' || status === '待答复' || status === '待外部确认' || status === '未达成' || status === '已延期' || status === '挂起'
        ? 'amber'
        : 'slate';
  return <Badge tone={tone} dot>{status}</Badge>;
}

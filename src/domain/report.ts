import { deriveTasks, riskRank } from './derive';
import { addDays, formatISO, parseLocalDate } from './dates';
import type { WorkbenchState } from './model';
import { PROJECT_CONFIG } from '../config/project';

function shortDate(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * 从当前台账生成精简周报草稿（五段、每段默认最多 3 条）。
 * 口径：本周成果按人工维护的汇报素材；下周计划只认落在未来 7 天的新承诺，
 * 已到期或逾期的历史承诺单独汇总，不自动挪入下周计划。
 */
export function generateReportDraft(state: WorkbenchState, today = new Date(), reportAudience = PROJECT_CONFIG.reportAudience): string {
  const committed = deriveTasks(state.tasks, today)
    .filter(({ done, cancelled, promise }) => !done && !cancelled && promise)
    .sort((a, b) => a.promise!.getTime() - b.promise!.getTime());
  const nextStart = addDays(today, 1);
  const nextEnd = addDays(today, 7);
  const planned = committed.filter(({ promise }) => promise!.getTime() >= nextStart.getTime() && promise!.getTime() <= nextEnd.getTime());
  const backlog = committed.filter(({ promise }) => promise!.getTime() < nextStart.getTime());
  const doneItems = state.materials.done;

  const flagged = state.risks.filter((r) => r.reportFlag && r.status !== '已关闭');
  const risks = (flagged.length ? flagged : state.risks.filter((r) => r.status !== '已关闭' && (r.level === '高' || r.level === '中高')))
    .slice()
    .sort((a, b) => riskRank(a.level) - riskRank(b.level) || a.targetClose.localeCompare(b.targetClose));
  const openDecisions = state.decisions
    .filter((d) => d.status === '待答复')
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const earliest = openDecisions.map((d) => parseLocalDate(d.deadline)).filter((d): d is Date => Boolean(d)).sort((a, b) => a.getTime() - b.getTime())[0];
  const month = today.getMonth() + 1;
  const lines: string[] = [];

  lines.push(`**${reportAudience} ${month} 月情况同步：** 本周已完成 ${doneItems.length} 项；下周计划交付 ${planned.length} 项${backlog.length ? `（另有 ${backlog.length} 项历史承诺已到期或逾期，需重新排期）` : ''}；重点风险 ${risks.length} 项；文末有 ${openDecisions.length} 件事需要您定，时间截至 ${earliest ? shortDate(earliest) : '待定'}。`);
  lines.push('');
  lines.push('### 一、本周已完成');
  doneItems.slice(0, 3).forEach((item) => lines.push(`- **${item.item}** —— ${item.result}${item.completedAt ? `（完成日 ${item.completedAt}）` : ''}`));
  if (!doneItems.length) lines.push('- 暂无已完成事项（请在汇报素材中补充本周成果）');
  if (doneItems.length > 3) lines.push(`另有 ${doneItems.length - 3} 项已完成，详见汇报素材。`);
  lines.push('');
  lines.push('### 二、下周计划交付');
  planned.slice(0, 3).forEach((item, index) => {
    lines.push(`${index + 1}. **${item.task.name}** —— 计划 ${formatISO(item.promise!)} · ${item.task.owner || '负责人待定'}${item.drift > 0 ? ` · 较基线晚 ${item.drift} 天` : ''}`);
  });
  if (!planned.length) lines.push(`1. 暂无重新承诺到下周（${shortDate(nextStart)}–${shortDate(nextEnd)}）的交付任务`);
  if (planned.length > 3) lines.push(`另有 ${planned.length - 3} 项下周计划，详见任务台账。`);
  if (backlog.length) {
    lines.push(`- **待重新排期：** 历史承诺已到期或逾期 ${backlog.length} 项，需逐项确认新的交付日期后才能纳入下周计划；最早承诺日 ${formatISO(backlog[0].promise!)}。`);
    backlog.slice(0, 3).forEach((item) => {
      lines.push(`  - ${item.task.name} —— 原承诺 ${formatISO(item.promise!)} · ${item.task.owner || '负责人待定'}${item.overdue > 0 ? ` · 已逾期 ${item.overdue} 天` : ' · 今日到期'}`);
    });
  }
  lines.push('');
  lines.push('### 三、可能无法闭环 / 风险');
  risks.slice(0, 3).forEach((risk) => lines.push(`- **[${risk.level}] ${risk.description}** —— 责任人：${risk.owner || '待定'}；应对：${risk.response || '待明确'}；计划 ${risk.targetClose || '待定'} 关闭`));
  if (!risks.length) lines.push('- 暂无需要上报的风险');
  if (risks.length > 3) lines.push(`另有 ${risks.length - 3} 项风险。`);
  lines.push('');
  lines.push('### 四、后续安排');
  state.materials.upcoming.slice(0, 3).forEach((item) => lines.push(`- **${item.date}** ${item.plan} —— ${item.note}`));
  if (!state.materials.upcoming.length) lines.push('- 暂无后续安排');
  if (state.materials.upcoming.length > 3) lines.push(`另有 ${state.materials.upcoming.length - 3} 项安排。`);
  lines.push('');
  lines.push('### 五、需要您定');
  openDecisions.slice(0, 3).forEach((item, index) => lines.push(`${index + 1}. **${item.item}** —— 请于 ${item.deadline} 前定：A）${item.optionA || '待补充'} / B）${item.optionB || '待补充'}；建议：${item.recommendation || '待补充'}`));
  if (!openDecisions.length) lines.push('1. 暂无待答复事项');
  if (openDecisions.length > 3) lines.push(`另有 ${openDecisions.length - 3} 件事项。`);
  lines.push('');
  lines.push(state.materials.closing || '以上，请指示。');
  return lines.join('\n');
}

export function reportToPlainText(markdown: string): string {
  return markdown
    .split(/\r?\n/)
    .map((line) => {
      let plain = line;
      if (/^###\s+/.test(plain)) plain = plain.replace(/^###\s+/, '');
      else if (/^##\s+/.test(plain)) plain = plain.replace(/^##\s+/, '');
      else if (/^\s*[-*]\s+/.test(plain)) plain = '• ' + plain.replace(/^\s*[-*]\s+/, '');
      return plain.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1');
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 将 AI 草稿/手工正文转换成周报 Markdown 文件。 */
export function reportFileMarkdown(body: string, dateLabel: string, customized = true): string {
  if (!customized) return '# 07 周报草稿\n';
  return `# 07 周报草稿\n\n> 由 React 工作台周报页提交，${dateLabel}。\n\n${body.trim()}\n`;
}

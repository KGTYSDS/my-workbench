import { CalendarRange, CircleAlert } from 'lucide-react';
import type { CSSProperties } from 'react';
import { PROJECT_CONFIG } from '../config/project';
import { EmptyState, PageIntro } from '../components/ui';
import { buildGanttWeeks, deriveTasks, type TaskInsight } from '../domain/derive';
import { formatISO } from '../domain/dates';
import type { Task } from '../domain/model';
import { useWorkbench } from '../store/WorkbenchContext';

function barTone(item: TaskInsight): string {
  if (item.done) return 'done';
  if (item.task.status === '已取消') return 'cancelled';
  if (item.overdue > 0) return 'late';
  if (item.task.status === '进行中') return 'doing';
  if (item.drift > 0) return 'drifted';
  return 'waiting';
}

const TONE_LABEL: Record<string, string> = {
  done: '已完成',
  cancelled: '已取消',
  late: '承诺已逾期',
  doing: '进行中',
  drifted: '基线已延',
  waiting: '未开始',
};

export function GanttView() {
  const { state } = useWorkbench();
  const insights = deriveTasks(state.tasks);
  const maxDrift = Math.max(0, ...insights.map((i) => i.drift));
  const extraWeeks = Math.ceil(maxDrift / 7);
  const weeks = buildGanttWeeks(state.tasks, extraWeeks);
  const firstWeek = weeks[0]?.week ?? 0;
  const totalWeeks = weeks.length || 1;
  const scheduled = insights.filter((i) => i.task.startWeek !== null);
  const unscheduled = insights.filter((i) => i.task.startWeek === null);
  const stages = [...new Set(state.tasks.map((t) => t.stage || '未分组'))];
  const weekPct = 100 / totalWeeks;

  function barStyle(task: Task): CSSProperties | null {
    if (task.startWeek === null) return null;
    const start = task.startWeek;
    const end = Math.max(start, task.endWeek ?? start);
    return { left: `${(start - firstWeek) * weekPct}%`, width: `${(end - start + 1) * weekPct}%` };
  }

  function promiseStyle(item: TaskInsight): CSSProperties | null {
    if (item.task.startWeek === null || item.drift <= 0) return null;
    const baselineEnd = Math.max(item.task.startWeek, item.task.endWeek ?? item.task.startWeek);
    const width = Math.min(totalWeeks - (baselineEnd + 1 - firstWeek), Math.ceil(item.drift / 7));
    if (width <= 0) return null;
    return { left: `${(baselineEnd + 1 - firstWeek) * weekPct}%`, width: `${width * weekPct}%` };
  }

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="DELIVERY TIMELINE"
        title="甘特视图"
        description={`以 ${PROJECT_CONFIG.w1Anchor}（W1 基准日）为锚点，对照计划跨度与重新承诺后的跨度。`}
        actions={<span className="soft-chip"><CalendarRange size={15} />W{firstWeek}–W{weeks[weeks.length - 1]?.week ?? firstWeek} · {totalWeeks} 周</span>}
      />

      {scheduled.length ? (
        <section className="panel gantt-panel">
          <header className="panel-head">
            <div><h2>交付时间轴</h2><p>共 {scheduled.length} 条已排期任务，按阶段分组</p></div>
            <span className="panel-meta">虚线尾段 = 当前承诺晚于基线的部分</span>
          </header>
          <div className="gantt-scroll">
            <div className="gantt-board" style={{ minWidth: `${310 + totalWeeks * 78}px`, '--week-count': totalWeeks } as CSSProperties}>
              <div className="gantt-row gantt-header">
                <div className="gantt-label">任务</div>
                <div className="gantt-weeks">
                  {weeks.map((w) => (
                    <div key={w.week} className={w.week === 0 ? 'is-baseline-week' : ''}>
                      <b>W{w.week}</b><span>{w.label}</span>
                    </div>
                  ))}
                </div>
              </div>
              {stages.map((stage) => {
                const list = scheduled.filter((i) => (i.task.stage || '未分组') === stage);
                if (!list.length) return null;
                return (
                  <div key={stage}>
                    <div className="gantt-row gantt-group"><div className="gantt-label">{stage}</div><div className="gantt-track-lines" /></div>
                    {list.map((item) => {
                      const t = item.task;
                      const style = barStyle(t);
                      const extension = promiseStyle(item);
                      const tone = barTone(item);
                      const progress = Math.round((t.progress ?? 0) * 100);
                      return (
                        <div className="gantt-row gantt-task-row" key={t.id}>
                          <div className="gantt-label"><span className="mono-id">{t.id}</span><span title={t.name}>{t.name}</span></div>
                          <div className="gantt-weeks gantt-lane">
                            {style && <div className="gantt-baseline" style={style} title={`计划周：W${t.startWeek}–W${t.endWeek ?? t.startWeek}`} />}
                            {style && <div className={`gantt-bar tone-${tone}`} style={style} title={`${TONE_LABEL[tone]} · 完成率 ${progress}%`}><i style={{ width: `${progress}%` }} /><span>{t.owner || '未指派'}</span></div>}
                            {extension && <div className="gantt-promise-ext" style={extension} title={`基线漂移 ${item.drift} 天`} />}
                            {item.drift > 0 && <span className="gantt-drift-label" style={{ left: extension ? `calc(${extension.left} + ${extension.width})` : undefined }}>+{item.drift}天</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="gantt-legend">
            <span><i className="lg-base" />计划跨度（浅色底）</span>
            <span><i className="lg-doing" />进行中</span>
            <span><i className="lg-done" />已完成</span>
            <span><i className="lg-late" />承诺已逾期</span>
            <span><i className="lg-wait" />未开始</span>
            <span><i className="lg-ext" />当前承诺晚于基线</span>
          </div>
        </section>
      ) : <EmptyState title="还没有排期任务" description="给任务填写开始周和完成周后，这里会生成时间轴。" />}

      {unscheduled.length > 0 && (
        <section className="panel unscheduled-panel">
          <header className="panel-head"><div><h2>尚未排期</h2><p>以下任务没有开始周，可在任务台账补充。</p></div><span className="panel-meta"><CircleAlert size={14} /> {unscheduled.length} 条</span></header>
          <div className="unscheduled-list">{unscheduled.map((item) => <span key={item.task.id}><b>{item.task.id}</b>{item.task.name}</span>)}</div>
        </section>
      )}
      <p className="view-footnote">当前日期 {formatISO(new Date())}；周标签按 W1 = {PROJECT_CONFIG.w1Anchor} 推算。</p>
    </div>
  );
}

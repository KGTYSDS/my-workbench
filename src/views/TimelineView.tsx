import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Check, CheckCircle2, ChevronRight, Clock3, History, ListTodo, Sparkles, X,
} from 'lucide-react';
import { PageIntro } from '../components/ui';
import { addDays, diffDays, formatISO, formatShort, parseLocalDate } from '../domain/dates';
import { deriveCompletionTimeline, isValidISODate, type CompletionEvent } from '../domain/timeline';
import type { Task } from '../domain/model';
import { useWorkbench } from '../store/WorkbenchContext';

type Density = 'day' | 'week' | 'month';

const DENSITIES: Array<{ id: Density; label: string; title: string; pixelsPerDay: number }> = [
  { id: 'day', label: '日', title: '日视图 · 逐日刻度', pixelsPerDay: 27 },
  { id: 'week', label: '周', title: '周视图 · 按周落点', pixelsPerDay: 17 },
  { id: 'month', label: '月', title: '月视图 · 回看全程', pixelsPerDay: 11 },
];

const TONES = ['mint', 'sky', 'violet', 'amber', 'rose'] as const;
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const AXIS_PADDING_DAYS = 3;

function toneFor(index: number): string {
  return TONES[index % TONES.length];
}

function formatCN(date: string): string {
  const parsed = parseLocalDate(date);
  if (!parsed) return date || '—';
  return `${parsed.getMonth() + 1} 月 ${parsed.getDate()} 日`;
}

interface AxisDay {
  date: Date;
  isWeekend: boolean;
  weekday: string;
  primary: string;
  secondary: string;
}

export function TimelineView() {
  const { state, dispatch, notify } = useWorkbench();
  const today = useMemo(() => new Date(), []);
  const todayISO = formatISO(today);
  const [density, setDensity] = useState<Density>('week');
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});
  const timeline = useMemo(() => deriveCompletionTimeline(state), [state]);
  const { confirmed, pendingTasks, undatedDeliverables, firstDate, lastDate, activeDays } = timeline;
  const scrollerRef = useRef<HTMLDivElement>(null);

  const axis = useMemo(() => {
    if (!confirmed.length || !firstDate || !lastDate) return null;
    const first = parseLocalDate(firstDate);
    const last = parseLocalDate(lastDate);
    if (!first || !last) return null;
    const start = addDays(first, -AXIS_PADDING_DAYS);
    const latest = last.getTime() > today.getTime() ? last : today;
    const end = addDays(latest, AXIS_PADDING_DAYS);
    const totalDays = diffDays(end, start) + 1;
    const days: AxisDay[] = Array.from({ length: totalDays }, (_, index) => {
      const date = addDays(start, index);
      return { date, weekday: WEEKDAYS[date.getDay()], isWeekend: date.getDay() === 0 || date.getDay() === 6, primary: '', secondary: '' };
    });
    return { start, end, totalDays, days, todayIndex: diffDays(today, start) };
  }, [confirmed.length, firstDate, lastDate, today]);

  const densityConfig = DENSITIES.find((item) => item.id === density) ?? DENSITIES[1];
  const ppd = densityConfig.pixelsPerDay;

  useEffect(() => {
    const el = scrollerRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [density, confirmed.length, axis?.totalDays]);

  function scrollToToday() {
    const el = scrollerRef.current;
    if (el) el.scrollTo({ left: el.scrollWidth, behavior: 'auto' });
  }

  function recordCompletion(task: Task, rawValue: string) {
    if (!rawValue) return;
    if (!isValidISODate(rawValue)) {
      notify('请填写有效的实际完成日期', 'error');
      return;
    }
    if (rawValue > todayISO) {
      notify('实际完成日不能晚于今天，请核对后再登记', 'error');
      return;
    }
    dispatch({ type: 'task/upsert', task: { ...task, completedAt: rawValue }, previousId: task.id });
    clearDraft(task.id);
    notify(`已点亮 ${task.id} · 实际完成日 ${rawValue}`);
  }

  function clearDraft(taskId: string) {
    setDateDrafts((previous) => {
      if (!(taskId in previous)) return previous;
      const next = { ...previous };
      delete next[taskId];
      return next;
    });
  }

  function tickFor(day: AxisDay, index: number): boolean {
    if (density === 'day') return true;
    if (density === 'week') return index === 0 || day.date.getDay() === 1;
    return index === 0 || day.date.getDate() === 1;
  }

  const deliverableCount = confirmed.filter((event) => event.kind === 'deliverable').length;
  const taskCount = confirmed.length - deliverableCount;
  const pendingCount = pendingTasks.length + undatedDeliverables.length;
  const boardStyle = {
    '--ppd': `${ppd}px`,
    '--timeline-width': `${(axis?.totalDays ?? 1) * ppd}px`,
  } as CSSProperties;

  return (
    <div className="view-enter timeline-view">
      <PageIntro
        eyebrow="COMPLETION CHRONICLE"
        title="实绩时间轴"
        description="把真正做完的事按实际完成日连成一条轨迹。这里不排未来计划：计划日、承诺日不会自动变成实绩，只有登记了真实完成日的成果与任务才会被点亮。"
        actions={<span className="soft-chip"><CheckCircle2 size={15} />已确认实绩 {confirmed.length} 项</span>}
      />

      <section className="retro-panel" aria-label="已确认实绩时间轴">
        <header className="retro-toolbar">
          <div className="retro-brand">
            <span className="retro-logo"><History size={19} /></span>
            <div><b>实绩回放</b><small>Done, not planned. 让已经发生的交付被看见</small></div>
          </div>
          <div className="retro-tools">
            <span className="retro-live"><i />已确认 {confirmed.length} 项</span>
            <div className="retro-density" role="group" aria-label="时间轴刻度密度">
              {DENSITIES.map((item) => (
                <button key={item.id} type="button" className={density === item.id ? 'is-active' : ''} aria-pressed={density === item.id} title={item.title} onClick={() => setDensity(item.id)}>{item.label}</button>
              ))}
            </div>
            <button type="button" className="retro-today-btn" onClick={scrollToToday} title="滚动到时间轴最右端的今天"><i />今天</button>
          </div>
        </header>

        <div className="retro-stats">
          <div className="retro-stat retro-stat-lead">
            <span className="retro-stat-icon"><Sparkles size={17} /></span>
            <div><small>已确认实绩</small><strong>{confirmed.length}<em>项</em></strong><p>只认真实完成日</p></div>
          </div>
          <div className="retro-stat">
            <span className="retro-stat-label"><i className="tone-dot tone-mint" />真实交付成果</span>
            <strong>{deliverableCount}<em>项</em></strong><p>汇报素材已完成事项</p>
          </div>
          <div className="retro-stat">
            <span className="retro-stat-label"><i className="tone-dot tone-sky" />已入轴台账任务</span>
            <strong>{taskCount}<em>项</em></strong><p>台账已完成且已补录日期</p>
          </div>
          <div className="retro-stat">
            <span className="retro-stat-label"><i className="tone-dot tone-amber" />待补实绩日</span>
            <strong className={pendingCount > 0 ? 'is-amber' : ''}>{pendingCount}<em>项</em></strong><p>{activeDays} 个有完成记录的日期</p>
          </div>
        </div>

        {axis ? (
          <div className="retro-body">
            <div className="retro-chart-wrap">
              <div className="retro-chart-scroll" ref={scrollerRef} tabIndex={0} aria-label="已完成事项日历轨道，可横向滚动">
                <div className="retro-chart" style={boardStyle}>
                  <div className="retro-axis">
                    <div className="retro-row-label">
                      <span className="retro-axis-caption"><CheckCircle2 size={15} />实际完成事项</span>
                      <small>{confirmed.length} 条有日期的实绩</small>
                    </div>
                    <div className="retro-axis-lane">
                      {axis.days.map((day, index) => tickFor(day, index) && (
                        <div key={index} className={`retro-tick ${index === 0 ? 'is-anchor' : ''} ${density === 'day' && day.isWeekend ? 'is-weekend' : ''}`} style={{ left: index * ppd }}>
                          <span>{density === 'day' ? day.weekday : density === 'week' ? (index === 0 ? '起点' : '周一') : (index === 0 ? '起点' : `${day.date.getFullYear()}`)}</span>
                          <b>{density === 'day' ? day.date.getDate() : density === 'week' ? formatShort(day.date) : `${day.date.getMonth() + 1} 月`}</b>
                        </div>
                      ))}
                      {axis.todayIndex >= 0 && axis.todayIndex < axis.totalDays && (
                        <span className="retro-now-line" style={{ left: (axis.todayIndex + 0.5) * ppd }}><i>今天</i></span>
                      )}
                    </div>
                  </div>

                  {confirmed.map((event, index) => {
                    const date = parseLocalDate(event.date);
                    const dayIndex = date ? diffDays(date, axis.start) : 0;
                    const center = dayIndex * ppd + ppd / 2;
                    const tone = toneFor(index);
                    return (
                      <div className="retro-row" key={event.id}>
                        <div className="retro-row-label">
                          <i className={`tone-pin tone-${tone}`} />
                          <div><b title={event.title}>{event.title}</b><small>{event.kind === 'deliverable' ? '交付成果 · 真实完成日' : `${event.reference} · ${event.owner || '未指派'}`}</small></div>
                        </div>
                        <div className="retro-lane">
                          {axis.todayIndex >= 0 && axis.todayIndex < axis.totalDays && <span className="retro-lane-today" style={{ left: (axis.todayIndex + 0.5) * ppd }} />}
                          <div className={`retro-event tone-${tone} kind-${event.kind}`} style={{ left: center }} tabIndex={0} title={`${event.date} 实际完成｜${event.title}${event.detail ? `｜${event.detail}` : ''}`}>
                            <i className="retro-event-glow" />
                            <CheckCircle2 size={14} /><b>{formatShort(date ?? today)}</b><span>完成</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="retro-legend">
                <span><i className="retro-legend-pin" />胶囊落点 = 实际完成日</span>
                <span><i className="retro-legend-now" />红珊瑚竖线 = 今天</span>
                <span className="retro-legend-note">胶囊仅作日期标记，横向长度不代表任务工期</span>
              </div>
            </div>

            <aside className="retro-rail" aria-label="完成实录">
              <header className="retro-rail-head"><span><History size={15} />完成实录</span><small>最近完成在最上 · {confirmed.length} 条</small></header>
              <div className="retro-rail-list">
                {confirmed.map((event, index) => (
                  <CompletionNote key={event.id} event={event} tone={toneFor(index)} featured={index === 0} />
                ))}
              </div>
            </aside>
          </div>
        ) : (
          <div className="retro-empty">
            <span><CheckCircle2 size={24} /></span>
            <div><b>还没有带真实完成日的实绩</b><p>给已完成的台账任务补录实际完成日，或在「数据与口径 → 汇报素材」里登记完成成果与日期，这里就会亮起第一束光。</p></div>
          </div>
        )}
      </section>

      {pendingCount > 0 && (
        <section className="panel retro-pending-panel" aria-label="待补录实际完成日的已完成任务">
          <header className="panel-head">
            <div>
              <h2><Clock3 size={17} />把已完成的任务，放到它真正完成的那天</h2>
              <p>以下任务已经标为「已完成」，但台账里还没有实际完成日。选择真实完成日并点击「确认登记」后才会入轴；选错可直接取消，计划日与当前承诺日不会自动填充。</p>
            </div>
            <span className="pending-count">{pendingTasks.length} 项任务待补录{undatedDeliverables.length > 0 ? ` · ${undatedDeliverables.length} 项成果缺日期` : ''}</span>
          </header>
          {pendingTasks.length > 0 && (
            <div className="retro-pending-grid">
              {pendingTasks.map((task) => {
                const selected = dateDrafts[task.id] ?? '';
                return (
                  <div className={`retro-pending-item ${selected ? 'is-staged' : ''}`} key={task.id}>
                    <span className="retro-pending-copy">
                      <span className="retro-pending-id">{task.id}</span>
                      <b>{task.name || '未命名任务'}</b>
                      <small>{task.owner || '未指派'} · {task.stage || '未分组'} · 计划完成 {task.planEnd || '未排期'}</small>
                    </span>
                    <div className="retro-date-entry">
                      <div className="retro-date-controls">
                        <input
                          type="date"
                          max={todayISO}
                          value={selected}
                          aria-label={`补录 ${task.id} ${task.name} 的实际完成日`}
                          onChange={(event) => setDateDrafts((previous) => ({ ...previous, [task.id]: event.target.value }))}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm retro-date-confirm"
                          disabled={!selected}
                          aria-label={`确认登记 ${task.id} 的实际完成日`}
                          onClick={() => recordCompletion(task, selected)}
                        ><Check size={14} />确认登记</button>
                        <button
                          type="button"
                          className="btn btn-sm retro-date-cancel"
                          disabled={!selected}
                          aria-label={`取消 ${task.id} 的日期选择`}
                          onClick={() => clearDraft(task.id)}
                        ><X size={13} />取消</button>
                      </div>
                      <span className="retro-date-hint">{selected ? `已选 ${selected} · 尚未登记，请确认` : '选择日期后点击「确认登记」'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {undatedDeliverables.length > 0 && (
            <div className="retro-undated">
              <span>汇报素材里这些已完成成果缺少有效完成日：{undatedDeliverables.join('、')}</span>
              <a href="#/data">去数据页补录 <ChevronRight size={14} /></a>
            </div>
          )}
          <footer className="retro-pending-foot">
            <span><ListTodo size={14} />也可以到<a href="#/tasks">任务台账</a>逐条编辑，在「实际完成日期」填写或更正。</span>
            <span>共 {confirmed.length + pendingCount} 项已完成记录 · 已入轴 {confirmed.length} 项</span>
          </footer>
        </section>
      )}

      <p className="view-footnote">口径：任务实绩日取任务台账的「实际完成日期」；交付成果取汇报素材的「完成日」。二者独立登记、不相互推断；旧版数据升级时实际完成日保持为空，需对照原始记录补录。</p>
    </div>
  );
}

function CompletionNote({ event, tone, featured }: { event: CompletionEvent; tone: string; featured: boolean }) {
  return (
    <article className={`retro-note tone-${tone} ${featured ? 'is-featured' : ''}`}>
      <div className="retro-note-meta">
        <time dateTime={event.date}>{formatCN(event.date)}</time>
        <span>{event.kind === 'deliverable' ? '交付成果' : '台账任务'}</span>
      </div>
      <h3>{event.title}</h3>
      {event.detail && <p>{event.detail}</p>}
      <small>{event.kind === 'deliverable' ? (featured ? '来自汇报素材 · 已确认完成' : event.reference) : `${event.reference} · ${event.owner || '未指派'}${event.stage ? ` · ${event.stage}` : ''}`}</small>
    </article>
  );
}

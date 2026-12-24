import { ArrowUpRight, CalendarDays, CheckCircle2, Clock3, CircleHelp, ListTodo, ShieldAlert, TrendingUp } from 'lucide-react';
import { HealthBadge, RiskBadge } from '../components/badges';
import { Button, PageIntro } from '../components/ui';
import { committedTasks, computeKpis, deriveTasks, sortRisks, stageProgress } from '../domain/derive';
import { formatShort, parseLocalDate } from '../domain/dates';
import type { ViewId } from '../hooks/useHashRoute';
import { useWorkbench } from '../store/WorkbenchContext';

export function OverviewView({ navigate }: { navigate: (view: ViewId) => void }) {
  const { state } = useWorkbench();
  const now = new Date();
  const kpis = computeKpis(state, now);
  const stages = stageProgress(state.tasks);
  const insights = deriveTasks(state.tasks, now);
  const focus = committedTasks(state.tasks).map((task) => insights.find((i) => i.task.id === task.id)!).filter(Boolean);
  const openRisks = sortRisks(state.risks.filter((r) => r.status !== '已关闭')).slice(0, 5);
  const earliestDecision = state.decisions
    .filter((d) => d.status === '待答复')
    .map((d) => d.deadline)
    .filter(Boolean)
    .sort()[0];
  const todayLabel = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日`;

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="PROJECT OVERVIEW"
        title="项目总览"
        description={`${todayLabel} · 把交付节奏、承诺和风险放在同一张图上。`}
        actions={<Button onClick={() => navigate('tasks')} icon={<ArrowUpRight size={16} />}>打开任务台账</Button>}
      />

      <div className="kpi-grid">
        <article className="kpi-card kpi-teal">
          <div className="kpi-icon"><ListTodo size={20} /></div>
          <div className="kpi-label">任务总数</div>
          <div className="kpi-value">{kpis.total}</div>
          <div className="kpi-foot">{stages.length} 个阶段 · {state.milestones.length} 个里程碑</div>
        </article>
        <article className="kpi-card kpi-green">
          <div className="kpi-icon"><CheckCircle2 size={20} /></div>
          <div className="kpi-label">已完成</div>
          <div className="kpi-value">{kpis.done}<small> / {kpis.total}</small></div>
          <div className="kpi-foot">完成率 {Math.round(kpis.completionRate * 1000) / 10}%</div>
        </article>
        <article className="kpi-card kpi-red">
          <div className="kpi-icon"><Clock3 size={20} /></div>
          <div className="kpi-label">承诺逾期</div>
          <div className="kpi-value">{kpis.late}</div>
          <div className="kpi-foot">{kpis.late ? '需要优先拉回的交付项' : '当前没有逾期承诺'}</div>
        </article>
        <article className="kpi-card kpi-amber">
          <div className="kpi-icon"><TrendingUp size={20} /></div>
          <div className="kpi-label">基线漂移</div>
          <div className="kpi-value">{kpis.drifted}<small> 项</small></div>
          <div className="kpi-foot">累计 {kpis.driftDays} 天 · 在任务台账管理承诺</div>
        </article>
        <article className="kpi-card kpi-blue">
          <div className="kpi-icon"><CircleHelp size={20} /></div>
          <div className="kpi-label">待拍板</div>
          <div className="kpi-value">{kpis.openDecisions}</div>
          <div className="kpi-foot">最早截止 {earliestDecision ? formatShort(parseLocalDate(earliestDecision) ?? now) : '—'}</div>
        </article>
      </div>

      <div className="overview-main-grid">
        <section className="panel stage-panel">
          <header className="panel-head">
            <div><h2>阶段进度</h2><p>各阶段已完成任务 / 全部任务</p></div>
            <span className="panel-meta">已完成 {kpis.done} · 进行中 {kpis.doing}</span>
          </header>
          <div className="stage-list">
            {stages.map((stage) => (
              <button className="stage-row" key={stage.stage} type="button" onClick={() => navigate('tasks')} title={`查看 ${stage.stage} 的任务`}>
                <span className="stage-name">{stage.stage}</span>
                <span className="stage-track"><i className={stage.ratio >= 1 ? 'is-done' : ''} style={{ width: `${Math.max(stage.ratio * 100, stage.done ? 2 : 0)}%` }} /></span>
                <span className="stage-number">{stage.done}<small>/{stage.total}</small></span>
              </button>
            ))}
          </div>
        </section>

        <section className="panel milestone-panel">
          <header className="panel-head">
            <div><h2>里程碑</h2><p>计划节点与实际达成</p></div>
            <span className="panel-meta">{state.milestones.filter((m) => m.achievement === '已达成').length} / {state.milestones.length} 已达成</span>
          </header>
          <div className="milestone-list">
            {state.milestones.map((m) => {
              const achieved = m.achievement === '已达成';
              return (
                <div className={`milestone-row ${achieved ? 'is-achieved' : ''}`} key={m.id}>
                  <div className="milestone-rail"><i /></div>
                  <div className="milestone-date">{m.planWeek !== null ? `W${m.planWeek} · ${m.planDate ? formatShort(parseLocalDate(m.planDate) ?? now) : '待定'}` : '待定'}</div>
                  <div className="milestone-copy">
                    <strong><span>{m.id}</span>{m.name}</strong>
                    <small>{m.achievement || '未判定'}{m.acceptor ? ` · ${m.acceptor}` : ''}</small>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="overview-bottom-grid">
        <section className="panel">
          <header className="panel-head">
            <div><h2>本周焦点</h2><p>只统计填了「当前承诺」且未完成的任务</p></div>
            <Button variant="ghost" size="sm" onClick={() => navigate('tasks')}>全部任务 <ArrowUpRight size={14} /></Button>
          </header>
          <div className="focus-list">
            {focus.slice(0, 8).map((item) => (
              <button type="button" className="focus-row" key={item.task.id} onClick={() => navigate('tasks')}>
                <span className="mono-id">{item.task.id}</span>
                <span className="focus-copy">
                  <strong>{item.task.name}</strong>
                  <small>{item.task.owner || '负责人待定'} · 承诺 {item.task.currentPromise}{item.overdue > 0 ? ` · 已逾期 ${item.overdue} 天` : ''}</small>
                </span>
                <HealthBadge health={item.health} />
              </button>
            ))}
            {!focus.length && <div className="inline-empty">暂无已承诺的交付任务</div>}
          </div>
        </section>

        <section className="panel">
          <header className="panel-head">
            <div><h2>未关闭风险</h2><p>按等级排序，优先关注高等级事项</p></div>
            <span className="panel-meta risk-count"><ShieldAlert size={14} /> {kpis.highRisks} 条中高以上</span>
          </header>
          <div className="risk-brief-list">
            {openRisks.map((risk) => (
              <button type="button" className="risk-brief" key={risk.id} onClick={() => navigate('risks')}>
                <div className="risk-brief-top"><RiskBadge level={risk.level} /><span className="mono-id">{risk.id} · {risk.category}</span><span className="risk-due"><CalendarDays size={13} /> {risk.targetClose || '待定'}</span></div>
                <p>{risk.description}</p>
                <small>{risk.owner || '责任人待定'} · 应对：{risk.response || '待补充'}</small>
              </button>
            ))}
            {!openRisks.length && <div className="inline-empty">暂无未关闭风险</div>}
          </div>
        </section>
      </div>
    </div>
  );
}

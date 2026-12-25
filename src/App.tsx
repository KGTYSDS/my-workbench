import { useEffect, useState, type ReactNode } from 'react';
import {
  BadgeCheck, BarChart3, CircleHelp, Database, FileText, HardDrive, History, Inbox, LayoutDashboard,
  ListTodo, Menu, MessageSquareWarning, ShieldAlert, X, type LucideIcon,
} from 'lucide-react';
import { Toast } from './components/ui';
import { ProjectSwitcher } from './components/ProjectSwitcher';
import { useHashRoute, type ViewId } from './hooks/useHashRoute';
import { formatISO } from './domain/dates';
import { isIssueClosed } from './domain/derive';
import { DataView } from './views/DataView';
import { deriveCompletionTimeline } from './domain/timeline';
import { DecisionsView } from './views/DecisionsView';
import { GanttView } from './views/GanttView';
import { InsertsView } from './views/InsertsView';
import { IssuesView } from './views/IssuesView';
import { MilestonesView } from './views/MilestonesView';
import { OverviewView } from './views/OverviewView';
import { ReportView } from './views/ReportView';
import { RisksView } from './views/RisksView';
import { TasksView } from './views/TasksView';
import { TimelineView } from './views/TimelineView';
import { diskSyncStatus } from './store/folderSyncStatus';
import { useWorkbench } from './store/WorkbenchContext';

interface NavItem {
  id: ViewId;
  label: string;
  hint: string;
  icon: LucideIcon;
  group: '监控' | '现场' | '向上' | '数据';
}

const NAV: NavItem[] = [
  { id: 'overview', label: '总览', hint: '项目全景', icon: LayoutDashboard, group: '监控' },
  { id: 'tasks', label: '任务台账', hint: '交付与承诺', icon: ListTodo, group: '监控' },
  { id: 'gantt', label: '甘特视图', hint: '基线 vs 承诺', icon: BarChart3, group: '监控' },
  { id: 'timeline', label: '实绩时间轴', hint: '已完成 · 回放', icon: History, group: '监控' },
  { id: 'milestones', label: '里程碑验收', hint: 'SOW 验收与证据', icon: BadgeCheck, group: '监控' },
  { id: 'inserts', label: '插单池', hint: 'WSJF 优先级', icon: Inbox, group: '现场' },
  { id: 'risks', label: '风险台账', hint: '风险与应对', icon: ShieldAlert, group: '现场' },
  { id: 'issues', label: '问题登记', hint: '实施过程记录', icon: MessageSquareWarning, group: '现场' },
  { id: 'report', label: '周报生成', hint: '自动取数草稿', icon: FileText, group: '向上' },
  { id: 'decisions', label: '待拍板', hint: '需要您定的事', icon: CircleHelp, group: '向上' },
  { id: 'data', label: '数据与口径', hint: '本地存储管理', icon: Database, group: '数据' },
];

const TITLES: Record<ViewId, { title: string; subtitle: string }> = {
  overview: { title: '项目总览', subtitle: '交付节奏、承诺与风险一屏掌握' },
  tasks: { title: '任务台账', subtitle: '基线计划与当前承诺分开管理' },
  gantt: { title: '甘特视图', subtitle: '按周看清计划跨度与基线漂移' },
  timeline: { title: '实绩时间轴', subtitle: '按真实完成日回放已做完的事' },
  milestones: { title: '里程碑验收', subtitle: '对照合同 / SOW 管理验收动作与证据' },
  inserts: { title: '插单池', subtitle: '现场任务排序与价值判断' },
  risks: { title: '风险台账', subtitle: '识别、应对、跟踪直到关闭' },
  issues: { title: '问题登记', subtitle: '记录实施过程，跟踪到验证闭环' },
  report: { title: '周报生成', subtitle: '从台账自动汇总，编辑后自动保存' },
  decisions: { title: '待拍板', subtitle: '把需要拍板的事准备清楚' },
  data: { title: '数据与口径', subtitle: '本地持久化、备份与同步' },
};

export default function App() {
  const [route] = useHashRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const { state, savedAt, folderSync, persistenceError, project } = useWorkbench();
  const meta = TITLES[route];
  const today = new Date();
  const weekday = ['日', '一', '二', '三', '四', '五', '六'][today.getDay()];
  const diskStatus = diskSyncStatus(state, folderSync);
  const localSaved = !persistenceError;
  const lastSyncMoment = folderSync ? formatSyncMoment(folderSync.lastSyncedAt) : '';
  const lastSyncAction = folderSync?.operation === 'read' ? '读取' : '写回';
  const diskLabel = diskStatus === 'synced' ? '磁盘已同步' : diskStatus === 'pending' ? '磁盘未回写' : '磁盘未写回';
  const diskCompact = diskStatus === 'synced' ? '磁盘已同步' : diskStatus === 'pending' ? '磁盘待写回' : '磁盘未写回';
  const diskDetail = diskStatus === 'synced'
    ? `${folderSync?.operation === 'read' ? '已对齐' : '已写回'} · ${lastSyncMoment}`
    : diskStatus === 'pending' ? `上次${lastSyncAction} ${lastSyncMoment}` : '尚未同步';

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [route]);

  const counts: Partial<Record<ViewId, string>> = {
    overview: String(state.tasks.length),
    milestones: String(state.milestones.length),
    inserts: String(state.inserts.length),
    risks: String(state.risks.length),
    issues: String(state.issues.filter((i) => !isIssueClosed(i.status)).length || ''),
    timeline: String(deriveCompletionTimeline(state).confirmed.length || ''),
    decisions: String(state.decisions.filter((d) => d.status === '待答复').length || ''),
  };

  const views: Record<ViewId, ReactNode> = {
    overview: <OverviewView navigate={(next) => { window.location.hash = `/${next}`; }} />,
    tasks: <TasksView />,
    gantt: <GanttView />,
    timeline: <TimelineView />,
    milestones: <MilestonesView />,
    inserts: <InsertsView />,
    risks: <RisksView />,
    issues: <IssuesView />,
    report: <ReportView />,
    decisions: <DecisionsView />,
    data: <DataView />,
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'is-open' : ''}`} aria-label="主导航">
        <div className="brand">
          <span className="brand-mark"><i /><i /><i /></span>
          <div><b>项目工作台</b><small>本地多项目交付工作台</small></div>
          <button type="button" className="sidebar-close" onClick={() => setMenuOpen(false)} aria-label="关闭导航"><X size={20} /></button>
        </div>
        <ProjectSwitcher />
        <div className="baseline-tag"><span>W1 BASELINE</span><b>{project.w1Anchor}</b></div>
        <nav className="side-nav">
          {(['监控', '现场', '向上', '数据'] as const).map((group) => (
            <div className="nav-group" key={group}>
              <div className="nav-group-label">{group}</div>
              {NAV.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                return (
                  <a key={item.id} href={`#/${item.id}`} className={route === item.id ? 'is-active' : ''} onClick={() => setMenuOpen(false)} aria-current={route === item.id ? 'page' : undefined}>
                    <span className="nav-icon"><Icon size={18} strokeWidth={1.8} /></span>
                    <span className="nav-copy"><b>{item.label}</b><small>{item.hint}</small></span>
                    {counts[item.id] && <span className="nav-count">{counts[item.id]}</span>}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className={`local-state is-${diskStatus}${localSaved ? '' : ' is-error'}`}>
            <i />
            <span>
              <b>{localSaved ? '浏览器已自动保存' : '浏览器保存失败'}</b>
              <small>{diskStatus === 'pending' ? '磁盘未回写 · 有待同步修改' : diskStatus === 'synced' ? `磁盘已同步 · ${lastSyncMoment}` : '磁盘尚未写回 · 仅在本浏览器'}</small>
            </span>
          </div>
          <a href="#/data" className={`sidebar-data-link ${diskStatus === 'pending' ? 'has-pending' : ''}`}>
            <HardDrive size={15} />{diskStatus === 'pending' ? '有修改待写回磁盘 · 去处理' : '管理本机数据与备份'}
          </a>
        </div>
      </aside>
      {menuOpen && <div className="sidebar-scrim" onClick={() => setMenuOpen(false)} />}

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="mobile-menu-btn" onClick={() => setMenuOpen(true)} aria-label="打开导航"><Menu size={21} /></button>
            <div><span className="topbar-eyebrow">{project.name} · {meta.subtitle}</span><h1>{meta.title}</h1></div>
          </div>
          <div className="topbar-right">
            <div className="date-block"><CalendarGlyph /><span><b>{today.getMonth() + 1} 月 {today.getDate()} 日</b><small>星期{weekday} · {today.getFullYear()}</small></span></div>
            <span className="topbar-divider" />
            <div className="status-cluster" aria-label="保存状态" aria-live="polite">
              <div
                className={`saved-pill local-save-pill ${localSaved ? '' : 'is-error'}`}
                role="status"
                aria-label={`浏览器保存状态：${localSaved ? '已保存' : '保存失败'}，${formatClockTime(savedAt)}`}
                title={localSaved ? `已写入此浏览器 localStorage：${savedAt}。刷新或重新打开本页可恢复；不会自动更新磁盘 Markdown。` : persistenceError}
              >
                <i />
                <span>
                  <b><span className="status-label-full">{localSaved ? '浏览器已保存' : '浏览器未保存'}</span><span className="status-label-compact" aria-hidden="true">{localSaved ? '浏览器' : '未保存'}</span></b>
                  <small>{formatClockTime(savedAt)}</small>
                </span>
              </div>
              <a
                className={`saved-pill disk-save-pill is-${diskStatus}`}
                href="#/data"
                aria-label={`磁盘同步状态：${diskLabel}，${diskDetail}`}
                title={diskStatus === 'pending'
                  ? `浏览器中的数据在上次${lastSyncAction}后有修改；磁盘 Markdown 尚未更新。点击前往「数据与口径」手动写回。`
                  : diskStatus === 'synced'
                    ? `当前版本与上次${lastSyncAction}的“${folderSync?.folderName}”文件夹一致（${lastSyncAction} ${folderSync?.fileCount} 个 Markdown）。外部改写磁盘文件不会被自动侦测。`
                    : '当前数据只保存在此浏览器，尚未写回本地磁盘。点击前往「数据与口径」连接数据文件夹并写回。'}
              >
                <i />
                <span>
                  <b><span className="status-label-full">{diskLabel}</span><span className="status-label-compact" aria-hidden="true">{diskCompact}</span></b>
                  <small>{diskDetail}</small>
                </span>
              </a>
            </div>
          </div>
        </header>
        <main className="main-content" id="main-content">
          {route !== 'data' && diskStatus !== 'synced' && (
            <div className={`unflushed-banner is-${diskStatus}`} role="status" aria-live="polite" data-testid="unflushed-banner">
              <span className="unflushed-mark"><HardDrive size={19} /></span>
              <div className="unflushed-copy">
                <b>{diskStatus === 'pending' ? '浏览器里的修改尚未写回磁盘文件夹' : '当前数据尚未写回磁盘文件夹'}</b>
                {diskStatus === 'pending' ? (
                  <p>浏览器已于 {formatClockTime(savedAt)} 保存；上次{lastSyncAction} {folderSync?.folderName} · {lastSyncMoment}。现在磁盘 Markdown 仍是上次的版本。</p>
                ) : (
                  <p>现在只保存在这个浏览器（localStorage），刷新或重开不丢；清理浏览器数据可能丢失，磁盘 Markdown 也未更新。建议连接文件夹并写回一次。</p>
                )}
              </div>
              <a className="unflushed-action" href="#/data">{diskStatus === 'pending' ? '去写回' : '去设置同步'} <span aria-hidden="true">→</span></a>
            </div>
          )}
          {views[route]}
        </main>
        <footer className="app-footer"><span>{project.name} · 本地交付工作台 v2</span><span>浏览器自动保存 · 磁盘 Markdown 需手动写回 · <a href="#/data">备份与本地同步</a></span></footer>
      </div>
      <Toast />
      <span className="sr-only" data-testid="current-route">{route}</span>
    </div>
  );
}

function CalendarGlyph() {
  const date = formatISO(new Date());
  return <span className="calendar-glyph" aria-label={date}><b>{new Date().getDate()}</b></span>;
}

function formatClockTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatSyncMoment(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  const now = new Date();
  const clock = date.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' });
  if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) return clock;
  return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${clock}`;
}

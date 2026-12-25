import { useState } from 'react';
import {
  Check, FolderKanban, FolderOpen, HardDrive, Plus, Settings2, ShieldCheck, Sparkles, Trash2,
} from 'lucide-react';
import { Button, FormField, Modal } from './ui';
import { projectKindLabel } from './ProjectSwitcher';
import { PROJECT_CONFIG } from '../config/project';
import { useWorkbench } from '../store/WorkbenchContext';
import type { ProjectProfile } from '../store/projects';

type EditorMode = 'create' | 'edit';

interface ProjectDraft {
  name: string;
  subtitle: string;
  w1Anchor: string;
  reportAudience: string;
  template: 'blank' | 'demo';
}

function blankDraft(): ProjectDraft {
  return {
    name: '',
    subtitle: '',
    w1Anchor: PROJECT_CONFIG.w1Anchor,
    reportAudience: PROJECT_CONFIG.reportAudience,
    template: 'blank',
  };
}

function HubGlyph({ project }: { project: ProjectProfile }) {
  if (project.kind === 'demo') return <Sparkles size={18} />;
  if (project.kind === 'local') return <HardDrive size={18} />;
  return <FolderKanban size={18} />;
}

/**
 * 数据与口径页的项目中心：切换、新建（空白/演示副本）、编辑口径、删除自建项目。
 * 这里只改浏览器内的项目注册表与分项目数据；真实 Markdown 原文只在文件夹写回时变化。
 */
export function ProjectHub() {
  const {
    project, projects, switchProject, createProject, updateProject, deleteProject, notify,
  } = useWorkbench();
  const [mode, setMode] = useState<EditorMode | null>(null);
  const [draft, setDraft] = useState<ProjectDraft>(blankDraft);
  const [error, setError] = useState('');

  const customCount = projects.filter((item) => item.kind === 'custom').length;

  function openCreate() {
    setDraft(blankDraft());
    setError('');
    setMode('create');
  }

  function openEdit() {
    setDraft({
      name: project.name,
      subtitle: project.subtitle,
      w1Anchor: project.w1Anchor,
      reportAudience: project.reportAudience,
      template: project.initial === 'demo' ? 'demo' : 'blank',
    });
    setError('');
    setMode('edit');
  }

  function choose(id: string) {
    if (!switchProject(id)) notify('项目切换失败：浏览器本地存储不可用', 'error');
  }

  function save() {
    if (!mode) return;
    const result = mode === 'create'
      ? createProject({ ...draft, template: draft.template })
      : updateProject({ name: draft.name, subtitle: draft.subtitle, w1Anchor: draft.w1Anchor, reportAudience: draft.reportAudience });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (mode === 'edit') notify(`已保存项目口径：${result.project.name}`);
    setMode(null);
    setError('');
  }

  function removeCurrent() {
    if (project.kind !== 'custom') return;
    const confirmed = window.confirm(
      `确认删除本地自建项目「${project.name}」？\n\n`
      + '将清除此项目保存在当前浏览器中的台账、历史快照、磁盘同步记录和文件夹授权，且无法撤销。\n'
      + '不会删除磁盘上的真实 Markdown 文件或 Git 仓库。\n\n'
      + '建议先在左侧「导出完整 JSON 备份」留档。',
    );
    if (!confirmed) return;
    const result = deleteProject(project.id);
    if (!result.ok) notify(result.error, 'error');
  }

  return (
    <section className="panel project-hub" data-testid="project-hub">
      <header className="panel-head">
        <div>
          <h2><FolderKanban size={18} />多项目工作区</h2>
          <p>各项目独立保存业务台账、历史快照、磁盘同步记录与文件夹授权；切换项目不会混用数据。</p>
        </div>
        <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate} data-testid="new-project-btn">新建项目</Button>
      </header>
      <div className="project-hub-grid">
        <article className="project-current-card">
          <div className="project-current-top">
            <span className={`project-hub-icon is-${project.kind}`}><HubGlyph project={project} /></span>
            <div className="project-current-copy">
              <div className="project-current-tags">
                <span className="project-current-label">当前工作区</span>
                <i className={`project-kind-tag is-${project.kind}`}>{projectKindLabel(project)}</i>
              </div>
              <h3>{project.name}</h3>
              <p>{project.subtitle || '独立台账与本地数据空间'}</p>
            </div>
            <div className="project-current-actions">
              <Button size="sm" icon={<Settings2 size={15} />} onClick={openEdit} data-testid="edit-project-btn">编辑项目</Button>
              {project.kind === 'custom' && (
                <Button size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={removeCurrent} data-testid="delete-project-btn">删除</Button>
              )}
            </div>
          </div>
          <dl className="project-current-meta">
            <div><dt>W1 基准日</dt><dd>{project.w1Anchor}</dd></div>
            <div><dt>周报称呼</dt><dd>{project.reportAudience}</dd></div>
            <div><dt>初始数据</dt><dd>{project.kind === 'local' ? '本机真实种子 · 仅本机' : project.initial === 'demo' ? '虚构演示模板' : '空白台账'}</dd></div>
          </dl>
        </article>

        <div className="project-list" aria-label="全部项目">
          <div className="project-list-head"><b>全部项目</b><span>{projects.length} 个{ customCount ? ` · ${customCount} 个自建` : ''}</span></div>
          <div className="project-list-rows">
            {projects.map((item) => {
              const active = item.id === project.id;
              return (
                <div className={`project-list-row${active ? ' is-current' : ''}`} key={item.id} data-testid={`project-row-${item.id}`}>
                  <span className={`project-row-icon is-${item.kind}`}><HubGlyph project={item} /></span>
                  <span className="project-row-copy">
                    <b>{item.name}</b>
                    <small>{item.subtitle || '本机自建项目 · 独立数据空间'}</small>
                  </span>
                  <i className={`project-kind-tag is-${item.kind}`}>{projectKindLabel(item)}</i>
                  {active ? <span className="project-row-active"><Check size={14} />使用中</span> : (
                    <Button size="sm" variant="ghost" icon={<FolderOpen size={14} />} onClick={() => choose(item.id)} data-testid={`switch-project-hub-${item.id}`}>切换</Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="project-isolation-note">
        <ShieldCheck size={17} />
        <p><b>数据隔离：</b>随 Git 提交的只有 <code>src/seed/demo/</code> 下的虚构演示数据。本机真实项目、自建项目及其 Markdown、浏览器台账、备份和文件夹授权均不进入仓库；每个项目只读取自己的数据空间。</p>
      </div>

      <Modal
        open={mode !== null}
        onClose={() => { setMode(null); setError(''); }}
        eyebrow={mode === 'create' ? 'NEW LOCAL PROJECT' : 'PROJECT SETTINGS'}
        title={mode === 'create' ? '新建本地项目' : `编辑项目 · ${project.name}`}
        size="md"
        footer={<><Button onClick={() => { setMode(null); setError(''); }}>取消</Button><Button variant="primary" icon={<Check size={16} />} onClick={save} data-testid="save-project-btn">{mode === 'create' ? '创建并进入项目' : '保存项目设置'}</Button></>}
      >
        <p className="project-modal-intro">
          {mode === 'create'
            ? '新项目只保存在当前浏览器，不写入源码种子或 Git 仓库。创建后可直接开始录入真实台账。'
            : '修改仅影响当前项目；W1 基准日会同时驱动该项目的甘特周轴与周报默认称呼。不会自动改写磁盘原文。'}
        </p>
        {error && <div className="project-form-error" role="alert">{error}</div>}
        <div className="form-grid project-form-grid">
          <FormField label="项目名称" required wide>
            <input id="project-name-input" value={draft.name} maxLength={48} placeholder="例如：客户交付项目" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </FormField>
          <FormField label="项目副标题 / 说明" hint="展示在侧栏切换卡片与项目列表中，可留空" wide>
            <input id="project-subtitle-input" value={draft.subtitle} maxLength={96} placeholder="例如：客户名称 · 建设内容" onChange={(event) => setDraft({ ...draft, subtitle: event.target.value })} />
          </FormField>
          <FormField label="W1 基准日" required hint="建议选周一；计划周轴按 W1 + 周数 × 7 天计算">
            <input id="project-anchor-input" type="date" value={draft.w1Anchor} onChange={(event) => setDraft({ ...draft, w1Anchor: event.target.value })} />
          </FormField>
          <FormField label="周报开头称呼" hint="留空则使用「各位同事，项目」">
            <input id="project-audience-input" value={draft.reportAudience} maxLength={80} placeholder="例如：各位领导、同事" onChange={(event) => setDraft({ ...draft, reportAudience: event.target.value })} />
          </FormField>
          {mode === 'create' && (
            <fieldset className="project-template-field field-wide">
              <legend>初始数据</legend>
              <div className="project-template-options">
                <label className={`project-template-option${draft.template === 'blank' ? ' is-selected' : ''}`} data-testid="template-blank">
                  <input type="radio" name="project-template" value="blank" checked={draft.template === 'blank'} onChange={() => setDraft({ ...draft, template: 'blank' })} />
                  <span className="project-template-mark"><FolderKanban size={18} /></span>
                  <span><b>空白项目 <i>推荐用于真实工作</i></b><small>0 条任务 / 风险 / 问题，口径与标题全新开始</small></span>
                </label>
                <label className={`project-template-option${draft.template === 'demo' ? ' is-selected' : ''}`} data-testid="template-demo">
                  <input type="radio" name="project-template" value="demo" checked={draft.template === 'demo'} onChange={() => setDraft({ ...draft, template: 'demo' })} />
                  <span className="project-template-mark"><Sparkles size={18} /></span>
                  <span><b>虚构演示副本 <i>适合试用</i></b><small>复制内置演示内容，与演示项目完全独立，可随意修改</small></span>
                </label>
              </div>
            </fieldset>
          )}
        </div>
      </Modal>
    </section>
  );
}

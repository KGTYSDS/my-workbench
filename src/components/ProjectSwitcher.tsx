import { useState } from 'react';
import { Check, ChevronDown, FolderKanban, HardDrive, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import { Modal } from './ui';
import type { ProjectProfile } from '../store/projects';
import { useWorkbench } from '../store/WorkbenchContext';

export function projectKindLabel(project: ProjectProfile): string {
  if (project.kind === 'demo') return '演示';
  if (project.kind === 'local') return '本机真实';
  return '本地自建';
}

function ProjectGlyph({ project, size = 17 }: { project: ProjectProfile; size?: number }) {
  if (project.kind === 'demo') return <Sparkles size={size} />;
  if (project.kind === 'local') return <HardDrive size={size} />;
  return <FolderKanban size={size} />;
}

export function ProjectSwitcher() {
  const { project, projects, switchProject, notify } = useWorkbench();
  const [open, setOpen] = useState(false);

  function choose(id: string) {
    if (id === project.id) {
      setOpen(false);
      return;
    }
    if (!switchProject(id)) {
      notify('项目切换失败：浏览器本地存储不可用', 'error');
      return;
    }
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        className="project-switch-trigger"
        onClick={() => setOpen(true)}
        aria-label={`切换项目，当前：${project.name}`}
        aria-haspopup="dialog"
        data-testid="project-switcher"
      >
        <span className="project-switch-mark"><ProjectGlyph project={project} /></span>
        <span className="project-switch-copy">
          <small>当前项目 · {projectKindLabel(project)}</small>
          <b>{project.name}</b>
          <em>{project.subtitle || '独立台账与本地数据'}</em>
        </span>
        <span className="project-switch-chevron"><ChevronDown size={16} /></span>
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        eyebrow="PROJECT WORKSPACES"
        title="切换项目"
        size="md"
        footer={<a className="btn btn-secondary project-manage-link" href="#/data" onClick={() => setOpen(false)}><Plus size={15} />新建、编辑与数据管理</a>}
      >
        <p className="project-switch-intro">每个项目有独立的任务、风险、周报口径、快照和磁盘同步记录。切换只改变当前工作区，不会改动任何数据。</p>
        <div className="project-switch-list" role="list">
          {projects.map((item) => {
            const active = item.id === project.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`project-switch-option${active ? ' is-current' : ''}`}
                onClick={() => choose(item.id)}
                disabled={active}
                data-testid={`switch-project-${item.id}`}
                aria-current={active ? 'true' : undefined}
              >
                <span className="project-option-icon"><ProjectGlyph project={item} size={18} /></span>
                <span className="project-option-copy">
                  <span className="project-option-title"><b>{item.name}</b><i className={`project-kind-tag is-${item.kind}`}>{projectKindLabel(item)}</i></span>
                  <small>{item.subtitle || (item.kind === 'custom' ? '本机自建项目 · 独立数据空间' : '独立项目空间')}</small>
                </span>
                {active ? <span className="project-option-current"><Check size={15} />使用中</span> : <span className="project-option-switch">切换</span>}
              </button>
            );
          })}
        </div>
        <div className="project-isolation-hint"><ShieldCheck size={16} /><span>各项目数据仅驻留在此浏览器；Git 仓库只包含虚构演示数据。</span></div>
      </Modal>
    </>
  );
}

import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Download, Eye, FilePenLine, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { Button, PageIntro } from '../components/ui';
import { formatISO } from '../domain/dates';
import { serializeWeeklyReport } from '../domain/markdown';
import { generateReportDraft, reportToPlainText } from '../domain/report';
import { copyToClipboard, downloadText } from '../lib/download';
import { useWorkbench } from '../store/WorkbenchContext';

function inlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  return text.split(/(\*\*.*?\*\*)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>;
    return <span key={`${keyPrefix}-${index}`}>{part}</span>;
  });
}

type PreviewListItem = { text: string; children: PreviewList[] };
type PreviewList = { ordered: boolean; items: PreviewListItem[] };

function renderPreviewList(list: PreviewList, keyPrefix: string): ReactNode {
  const Tag = list.ordered ? 'ol' : 'ul';
  return (
    <Tag key={keyPrefix}>
      {list.items.map((item, index) => (
        <li key={index}>
          {inlineMarkdown(item.text, `${keyPrefix}-${index}`)}
          {item.children.map((child, childIndex) => renderPreviewList(child, `${keyPrefix}-${index}-${childIndex}`))}
        </li>
      ))}
    </Tag>
  );
}

function ReportPreview({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let lists: Array<{ indent: number; list: PreviewList }> = [];
  let roots: PreviewList[] = [];
  function flushList() {
    if (!roots.length) return;
    roots.forEach((root, rootIndex) => nodes.push(renderPreviewList(root, `list-${nodes.length}-${rootIndex}`)));
    roots = [];
    lists = [];
  }
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) { flushList(); return; }
    if (trimmed.startsWith('### ')) { flushList(); nodes.push(<h3 key={index}>{inlineMarkdown(trimmed.slice(4), `h3-${index}`)}</h3>); return; }
    if (trimmed.startsWith('## ')) { flushList(); nodes.push(<h2 key={index}>{inlineMarkdown(trimmed.slice(3), `h2-${index}`)}</h2>); return; }
    const ordered = /^(\d+)\.\s+(.+)$/.exec(trimmed);
    const bullet = /^[-*]\s+(.+)$/.exec(trimmed);
    if (ordered || bullet) {
      const indent = /^[ \t]*/.exec(line)?.[0].replace(/\t/g, '  ').length ?? 0;
      const isOrdered = Boolean(ordered);
      const text = ordered ? ordered[2] : bullet![1];
      // 同级列表换了标记类型就另起一个列表；缩进增加则挂到上一条下面。
      while (lists.length && (indent < lists[lists.length - 1].indent || (indent === lists[lists.length - 1].indent && lists[lists.length - 1].list.ordered !== isOrdered))) lists.pop();
      if (lists.length && indent > lists[lists.length - 1].indent) {
        const parent = lists[lists.length - 1].list.items;
        const child: PreviewList = { ordered: isOrdered, items: [{ text, children: [] }] };
        parent[parent.length - 1].children.push(child);
        lists.push({ indent, list: child });
      } else if (lists.length) {
        lists[lists.length - 1].list.items.push({ text, children: [] });
      } else {
        const root: PreviewList = { ordered: isOrdered, items: [{ text, children: [] }] };
        lists.push({ indent, list: root });
        roots.push(root);
      }
      return;
    }
    flushList();
    if (index === 0) nodes.push(<p className="report-lead" key={index}>{inlineMarkdown(trimmed, `lead-${index}`)}</p>);
    else if (/^以上[，,]?\s*请指示[。.]?$/.test(trimmed)) nodes.push(<p className="report-closing" key={index}>{trimmed}</p>);
    else nodes.push(<p key={index}>{inlineMarkdown(trimmed, `p-${index}`)}</p>);
  });
  flushList();
  return <article className="report-paper">{nodes.length ? nodes : <p className="report-empty">周报正文为空，可在左侧输入。</p>}</article>;
}

export function ReportView() {
  const { state, dispatch, notify, project } = useWorkbench();
  const draft = useMemo(() => generateReportDraft(state, new Date(), project.reportAudience), [state, project.reportAudience]);
  const custom = state.weeklyReport.customized;
  const value = custom ? state.weeklyReport.body : draft;
  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview'>('split');
  const draftIsStale = custom && state.weeklyReport.body !== draft;

  async function copyAll() {
    const ok = await copyToClipboard(reportToPlainText(value));
    notify(ok ? '已复制周报正文，可直接粘贴发送' : '复制失败，请手动选择正文', ok ? 'success' : 'error');
  }

  function download() {
    const md = serializeWeeklyReport({ body: value, customized: true, updatedAt: new Date().toISOString() }, formatISO(new Date()));
    downloadText(`周报_${formatISO(new Date())}.md`, md);
    notify('已下载周报 Markdown');
  }

  function regenerate() {
    if (custom && state.weeklyReport.body !== draft && !window.confirm('用当前台账重新生成草稿？你手工修改的周报正文会被覆盖，但不会影响其他台账。')) return;
    dispatch({ type: 'report/set-body', body: draft });
    notify('已根据当前台账重新生成周报草稿');
  }

  function restoreAuto() {
    if (!window.confirm('恢复为自动草稿模式？手工修改的周报正文将被清除，下次仍按最新台账自动生成。')) return;
    dispatch({ type: 'report/reset-auto' });
    notify('已恢复自动草稿模式');
  }

  return (
    <div className="view-enter">
      <PageIntro
        eyebrow="WEEKLY REPORT STUDIO"
        title="周报生成"
        description="按「本周已完成 → 下周计划交付 → 风险 → 后续安排 → 需要您定」组织；数字从台账自动取，每段默认最多 3 条，正文可直接修改并自动保存。"
        actions={<>
          <Button icon={<RefreshCw size={16} />} onClick={regenerate}>重新生成草稿</Button>
          <Button icon={<Copy size={16} />} onClick={copyAll}>复制正文</Button>
          <Button variant="primary" icon={<Download size={16} />} onClick={download}>下载 Markdown</Button>
        </>}
      />

      <div className="report-source-strip">
        <span><i>1</i>本周已完成 <b>汇报素材</b></span><span><i>2</i>下周计划交付 <b>任务台账 · 当前承诺</b></span><span><i>3</i>风险 <b>风险台账</b></span><span><i>4</i>后续安排 <b>汇报素材</b></span><span><i>5</i>需要您定 <b>待拍板</b></span>
      </div>

      <div className={`report-workspace mode-${viewMode}`}>
        <section className="panel report-editor-panel">
          <header className="editor-head">
            <div><span className="editor-icon"><FilePenLine size={16} /></span><div><h2>周报正文</h2><p>{custom ? '手工编辑版本 · 已自动保存到浏览器本机' : '自动草稿 · 开始编辑后自动转为手工版本并保存'}</p></div></div>
            <div className="editor-view-actions">
              <BadgeMode current={viewMode} mode="edit" label="编辑" onClick={() => setViewMode('edit')} />
              <BadgeMode current={viewMode} mode="split" label="分栏" onClick={() => setViewMode('split')} />
              <BadgeMode current={viewMode} mode="preview" label="预览" onClick={() => setViewMode('preview')} />
            </div>
          </header>
          <div className="editor-body">
            {viewMode !== 'preview' && (
              <textarea
                id="report-editor"
                data-testid="report-editor"
                aria-label="周报正文 Markdown"
                spellCheck={false}
                value={value}
                onChange={(e) => dispatch({ type: 'report/set-body', body: e.target.value })}
                placeholder="在这里输入周报正文，支持 **加粗**、### 小标题、有序/无序列表…"
              />
            )}
            {viewMode !== 'edit' && (
              <div className="report-preview-wrap">
                <div className="preview-top"><span><Eye size={14} />汇报预览</span>{custom ? (draftIsStale ? <em>已手工调整 · 与自动草稿不同</em> : <em><Check size={13} />与自动草稿一致</em>) : <em><Sparkles size={13} />实时草稿</em>}</div>
                <div className="paper-scroll"><ReportPreview markdown={value} /></div>
              </div>
            )}
          </div>
          <footer className="editor-foot">
            <span>{value.length} 字符 · {value.split(/\r?\n/).filter((l) => l.trim()).length} 段</span>
            <span className="editor-foot-actions">
              {custom && <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={restoreAuto}>恢复自动草稿</Button>}
              <span className="autosave-note"><i />自动保存</span>
            </span>
          </footer>
        </section>
      </div>
      <p className="view-footnote">口径：已完成看结果并保留完成日；下周计划只认未来 7 天的当前承诺，历史到期/逾期任务单独列为待重排；风险带责任人与应对；请示带选项、期限和建议。自动草稿每次进入都会按最新台账计算；一旦手工编辑，正文将以你的版本为准。</p>
    </div>
  );
}

function BadgeMode({ current, mode, label, onClick }: { current: string; mode: string; label: string; onClick: () => void }) {
  return <button type="button" className={current === mode ? 'is-active' : ''} onClick={onClick}>{label}</button>;
}

import type {
  FileChangeDto,
  FileViewDto,
  PlanStep,
  ProcessDto,
  ProjectDto,
  TreeEntryDto,
} from '@friday/shared';
import {
  Undo2,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleDot,
  File,
  Folder,
  Link2,
  OctagonAlert,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import { formatBytes } from '../lib/format';
import { DocumentActions } from './DocumentActions';
import { Markdown } from './Markdown';
import { ProcessList } from './Processes';
import { ProjectSearch } from './ProjectSearch';
import { Dialog } from './ui/dialog';

const PLAN_ICON = {
  pending: <Circle className="h-4 w-4 text-zinc-500" aria-label="pending" />,
  in_progress: <CircleDot className="h-4 w-4 text-sky-400" aria-label="in progress" />,
  completed: <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-label="completed" />,
  blocked: <OctagonAlert className="h-4 w-4 text-amber-400" aria-label="blocked" />,
};

function Plan({ plan }: { plan: PlanStep[] | null }) {
  if (!plan?.length) {
    return (
      <p className="px-3 text-xs text-zinc-500">
        No plan yet. Friday publishes one for multi-step tasks.
      </p>
    );
  }
  const done = plan.filter((s) => s.status === 'completed').length;
  return (
    <div className="px-3">
      <p className="mb-2 text-xs text-zinc-500">
        {done} of {plan.length} complete
      </p>
      <ol className="space-y-1.5">
        {plan.map((s, i) => (
          <li key={i} className="flex items-start gap-2 text-sm">
            <span className="mt-0.5 shrink-0">{PLAN_ICON[s.status]}</span>
            <span className={cn(s.status === 'completed' && 'text-zinc-500 line-through')}>
              {s.title}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TreeNode({
  entry,
  projectId,
  depth,
  onOpen,
}: {
  entry: TreeEntryDto;
  projectId: string;
  depth: number;
  onOpen: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [children, setChildren] = useState<TreeEntryDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    if (entry.type !== 'dir') {
      if (entry.type === 'file') onOpen(entry.path);
      return;
    }
    const next = !open;
    setOpen(next);
    if (next && children === null) {
      try {
        setChildren((await api.projectTree(projectId, entry.path)).entries);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }
  };

  return (
    <li>
      <button
        type="button"
        onClick={() => void toggle()}
        aria-expanded={entry.type === 'dir' ? open : undefined}
        className="flex min-h-6 w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-[13px] text-zinc-300 hover:bg-zinc-800"
        style={{ paddingLeft: `${depth * 12 + 4}px` }}
        title={entry.path}
      >
        {entry.type === 'dir' ? (
          <>
            <ChevronRight
              className={cn(
                'h-3 w-3 shrink-0 text-zinc-500 transition-transform',
                open && 'rotate-90',
              )}
            />
            <Folder className="h-3.5 w-3.5 shrink-0 text-sky-400/80" />
          </>
        ) : (
          <>
            <span className="w-3 shrink-0" />
            {entry.type === 'symlink' ? (
              <Link2 className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            ) : (
              <File className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            )}
          </>
        )}
        <span className="truncate">{entry.name}</span>
        {entry.type === 'file' && (
          <span className="ml-auto shrink-0 text-[11px] text-zinc-500">
            {formatBytes(entry.size)}
          </span>
        )}
      </button>
      {error && <p className="px-6 text-xs text-red-400">{error}</p>}
      {open && children && (
        <ul>
          {children.map((c) => (
            <TreeNode
              key={c.path}
              entry={c}
              projectId={projectId}
              depth={depth + 1}
              onOpen={onOpen}
            />
          ))}
          {children.length === 0 && (
            <li
              className="py-0.5 text-xs text-zinc-500"
              style={{ paddingLeft: `${(depth + 1) * 12 + 24}px` }}
            >
              empty
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

/** Generated documents: open in their app (desktop) or download. */
const DOCUMENT_FILE = /\.(pdf|docx|xlsx|pptx)$/i;

function DocumentFileViewer({
  projectId,
  path,
  remote,
  onClose,
}: {
  projectId: string;
  path: string;
  remote: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} title={path}>
      <p className="mb-3 text-sm text-zinc-300">
        A {path.split('.').at(-1)!.toUpperCase()} document. Open it in its app, or download it.
      </p>
      <DocumentActions projectId={projectId} path={path} remote={remote} />
    </Dialog>
  );
}

/** Image files open as images (the server checks the bytes; SVG is shown as an image only). */
export const IMAGE_FILE = /\.(png|jpe?g|webp|gif|svg)$/i;

function ImageFileViewer({
  projectId,
  path,
  onClose,
}: {
  projectId: string;
  path: string;
  onClose: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  return (
    <Dialog open onClose={onClose} title={path}>
      {failed ? (
        <p className="text-sm text-zinc-400">This image cannot be shown.</p>
      ) : (
        <div className="grid place-items-center rounded-md border border-zinc-800 bg-[repeating-conic-gradient(#27272a_0%_25%,#18181b_0%_50%)] bg-[length:16px_16px] p-2">
          <img
            src={api.projectRawUrl(projectId, path)}
            alt={path}
            onError={() => setFailed(true)}
            onLoad={(e) =>
              setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
            }
            className="max-h-[70vh] max-w-full object-contain"
          />
        </div>
      )}
      <p className="mt-2 text-[11px] text-zinc-500">
        {size ? `${size.w}×${size.h} px. ` : ''}Read-only view. Friday can look at this image with
        view_image.
      </p>
    </Dialog>
  );
}

/** Markdown files get a rendered preview; other text files open as highlighted source. */
export const MARKDOWN_FILE = /\.(md|markdown)$/i;

function decodeLink(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

/** Resolve a relative Markdown link against the file it appears in. */
function relativePath(from: string, href: string): string | null {
  const target = decodeLink(href.split('#')[0]!.split('?')[0]!);
  if (!target || target.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
  const parts = from.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.length ? parts.join('/') : null;
}

export function FileViewer({
  projectId,
  path,
  line = null,
  onClose,
  onOpenFile,
}: {
  projectId: string;
  path: string;
  /** Scroll to and mark this line (1-based). */
  line?: number | null;
  onClose: () => void;
  /** Open a relative Markdown link; without it, relative links open in a new tab. */
  onOpenFile?: (path: string, line?: number | null) => void;
}) {
  const [file, setFile] = useState<FileViewDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const markdown = MARKDOWN_FILE.test(path);
  const [mode, setMode] = useState<'preview' | 'source'>(
    markdown && line == null ? 'preview' : 'source',
  );

  useEffect(() => {
    let cancelled = false;
    api
      .projectFile(projectId, path)
      .then((f) => !cancelled && setFile(f))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [projectId, path]);

  // highlight.js (loaded on demand) escapes the source text, so its HTML output is safe to inject.
  const [highlighted, setHighlighted] = useState<{ file: FileViewDto; html: string } | null>(null);
  useEffect(() => {
    const content = file?.content;
    const language = file?.language;
    if (!file || !content || !language) return;
    let cancelled = false;
    void import('highlight.js/lib/common').then(({ default: hljs }) => {
      if (cancelled || !hljs.getLanguage(language)) return;
      setHighlighted({
        file,
        html: hljs.highlight(content, { language, ignoreIllegals: true }).value,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [file]);
  const html = highlighted?.file === file ? highlighted.html : null;

  // Scroll the requested line into view and mark it (measured from the rendered text).
  const preRef = useRef<HTMLPreElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const pre = preRef.current;
    if (!pre || !line) return;
    const style = getComputedStyle(pre);
    const height = parseFloat(style.lineHeight) || 16;
    const top = (parseFloat(style.paddingTop) || 0) + (line - 1) * height;
    pre.scrollTop = Math.max(0, top - 3 * height);
    setMark({ top, height });
  }, [line, file, html, mode]);

  const canPreview = markdown && !!file?.content && !file.binary && !file.tooLarge;

  const handleLink = (href: string): boolean => {
    if (href.startsWith('#')) {
      const id = decodeLink(href.slice(1));
      const target = [...(previewRef.current?.querySelectorAll('[id]') ?? [])].find(
        (el) => el.id === id,
      );
      target?.scrollIntoView({ block: 'start' });
      return true;
    }
    if (!onOpenFile || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return false;
    const target = relativePath(path, href);
    if (!target) return false;
    onOpenFile(target, null);
    return true;
  };

  return (
    <Dialog open onClose={onClose} title={mode === 'source' && line ? `${path}:${line}` : path}>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!file && !error && <p className="text-sm text-zinc-500">Loading…</p>}
      {file && (file.binary || file.tooLarge) && (
        <p className="text-sm text-zinc-400">
          {file.binary ? 'Binary file' : 'File too large to preview'} ({formatBytes(file.size)}).
        </p>
      )}
      {canPreview && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <div
            className="flex rounded-md border border-zinc-800 p-0.5 text-xs"
            role="group"
            aria-label="File view mode"
          >
            {(['preview', 'source'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  'rounded px-2.5 py-1',
                  mode === m ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200',
                )}
              >
                {m === 'preview' ? 'Preview' : 'Source'}
              </button>
            ))}
          </div>
          {line != null && mode === 'source' && (
            <span className="font-mono text-[11px] text-zinc-500">Line {line}</span>
          )}
        </div>
      )}
      {canPreview && mode === 'preview' ? (
        <div
          ref={previewRef}
          data-testid="markdown-preview"
          className="max-h-[70vh] overflow-auto break-words rounded-md border border-zinc-800 bg-zinc-950 px-4 py-3"
        >
          <Markdown content={file!.content!} onLinkClick={handleLink} scrollCode />
        </div>
      ) : (
        file?.content != null && (
          <pre
            ref={preRef}
            className="relative max-h-[70vh] overflow-auto rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono text-[0.78rem] leading-snug"
          >
            {mark && (
              <span
                aria-hidden
                data-testid="line-mark"
                className="pointer-events-none absolute inset-x-0 bg-sky-500/20"
                style={{ top: mark.top, height: mark.height }}
              />
            )}
            {html ? (
              <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <code>{file.content}</code>
            )}
          </pre>
        )
      )}
      <p className="mt-2 text-[11px] text-zinc-500">
        Read-only view. Credential files such as .env cannot be opened.
      </p>
    </Dialog>
  );
}

const CHANGE_LABEL: Record<FileChangeDto['change'], string> = {
  create: 'created',
  modify: 'modified',
  delete: 'deleted',
  move: 'moved',
};

function Changes({
  changes,
  onRevert,
}: {
  changes: FileChangeDto[];
  onRevert: (c: FileChangeDto) => void;
}) {
  if (changes.length === 0) {
    return <p className="px-3 text-xs text-zinc-500">No files changed in this conversation.</p>;
  }
  return (
    <ul className="space-y-1 px-2">
      {[...changes].reverse().map((c) => (
        <li key={c.id} className="flex items-center gap-2 rounded px-1 py-0.5 text-[13px]">
          <span
            className={cn(
              'w-16 shrink-0 text-[11px]',
              c.revertedAt
                ? 'text-zinc-500'
                : c.change === 'delete'
                  ? 'text-red-400'
                  : 'text-emerald-400',
            )}
          >
            {c.revertedAt ? 'undone' : CHANGE_LABEL[c.change]}
          </span>
          <span
            className={cn(
              'min-w-0 flex-1 truncate font-mono text-zinc-300',
              c.revertedAt && 'text-zinc-500 line-through',
            )}
            title={c.fromPath ? `${c.fromPath} → ${c.path}` : c.path}
          >
            {c.fromPath ? `${c.fromPath} → ${c.path}` : c.path}
          </span>
          {!c.revertedAt && (
            <button
              type="button"
              onClick={() => onRevert(c)}
              aria-label={`Undo change to ${c.path}`}
              title="Undo this change"
              className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

type SectionId = 'plan' | 'changes' | 'processes' | 'files';
const FOLDED_KEY = 'friday.sidePanel.folded';

function readFolded(): SectionId[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is SectionId => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Which panel sections are folded away; remembered in this browser. */
function useFoldedSections() {
  const [folded, setFolded] = useState<SectionId[]>(readFolded);
  const onToggle = (id: SectionId) =>
    setFolded((list) => {
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      try {
        localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable: the choice lasts until reload */
      }
      return next;
    });
  return { folded, onToggle };
}

/** A panel section whose heading folds it away and back. */
function PanelSection({
  id,
  title,
  extra = null,
  grow = false,
  folded,
  onToggle,
  children,
}: {
  id: SectionId;
  title: string;
  extra?: string | null;
  /** Takes the panel's remaining height while open (the file tree). */
  grow?: boolean;
  folded: SectionId[];
  onToggle: (id: SectionId) => void;
  children: ReactNode;
}) {
  const open = !folded.includes(id);
  const bodyId = `side-panel-${id}`;
  return (
    <section
      className={cn(
        'border-b border-zinc-800',
        open ? 'py-3' : 'py-1.5',
        open && grow && 'flex min-h-72 flex-1 flex-col border-b-0',
      )}
    >
      <h2 className="px-1.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => onToggle(id)}
          title={open ? `Hide ${title.toLowerCase()}` : `Show ${title.toLowerCase()}`}
          className="flex w-full items-center gap-1 rounded px-1.5 py-0.5 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-500 hover:bg-zinc-800/60 hover:text-zinc-300"
        >
          <ChevronRight
            className={cn('h-3 w-3 shrink-0 transition-transform', open && 'rotate-90')}
            aria-hidden
          />
          {title}
          {extra && ' '}
          {extra && (
            <span className="min-w-0 truncate normal-case tracking-normal text-zinc-500">
              {extra}
            </span>
          )}
        </button>
      </h2>
      {open && (
        <div id={bodyId} className={cn('mt-1.5', grow && 'flex min-h-0 flex-1 flex-col')}>
          {children}
        </div>
      )}
    </section>
  );
}

export function SidePanel({
  project,
  plan,
  changes,
  onRevert,
  processes = [],
  onStopProcess = () => undefined,
  onDismissProcess = () => undefined,
  onPreview,
}: {
  project: ProjectDto | null;
  plan: PlanStep[] | null;
  changes: FileChangeDto[];
  onRevert: (c: FileChangeDto) => void;
  processes?: ProcessDto[];
  onStopProcess?: (p: ProcessDto) => void;
  onDismissProcess?: (p: ProcessDto) => void;
  onPreview?: (url: string) => void;
}) {
  const [root, setRoot] = useState<TreeEntryDto[] | null>(null);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ path: string; line: number | null } | null>(null);
  const open = (path: string, line: number | null = null) => setViewing({ path, line });
  const projectId = project?.id ?? null;
  const fold = useFoldedSections();

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    api
      .projectTree(projectId)
      .then((t) => {
        if (cancelled) return;
        setRoot(t.entries);
        setTreeError(null);
      })
      .catch(
        (e: unknown) => !cancelled && setTreeError(e instanceof Error ? e.message : String(e)),
      );
    return () => {
      cancelled = true;
    };
    // Re-list when files change so the tree reflects applied and undone changes.
  }, [projectId, changes]);

  return (
    <aside
      aria-label="Plan and files"
      className="flex w-80 shrink-0 flex-col overflow-y-auto overflow-x-hidden border-l [overflow-wrap:anywhere] border-zinc-800 bg-zinc-900/30"
    >
      <PanelSection id="plan" title="Plan" {...fold}>
        <Plan plan={plan} />
      </PanelSection>
      <PanelSection
        id="changes"
        title="Changes"
        extra={changes.length > 0 ? `· ${changes.length}` : null}
        {...fold}
      >
        <Changes changes={changes} onRevert={onRevert} />
      </PanelSection>
      {project && processes.length > 0 && (
        <PanelSection id="processes" title="Processes" extra={`· ${processes.length}`} {...fold}>
          <ProcessList
            processes={processes}
            onStop={onStopProcess}
            onDismiss={onDismissProcess}
            {...(onPreview ? { onPreview } : {})}
          />
        </PanelSection>
      )}
      <PanelSection
        id="files"
        title="Files"
        extra={project ? `· ${project.name}` : null}
        grow
        {...fold}
      >
        {!project ? (
          <p className="px-3 text-xs text-zinc-500">Select a project to browse its files.</p>
        ) : !project.available ? (
          <p className="px-3 text-xs text-amber-400">
            {project.remote
              ? `${project.remote.name}'s host key is no longer trusted. Trust it again in Settings → SSH hosts.`
              : project.worktree?.status === 'discarded'
                ? 'Task discarded: its worktree folder was removed.'
                : 'The project folder is missing or has moved.'}
          </p>
        ) : treeError ? (
          <p className="px-3 text-xs text-red-400">{treeError}</p>
        ) : (
          <ProjectSearch key={project.id} projectId={project.id} onOpen={open}>
            <ul className="min-h-0 flex-1 overflow-y-auto px-1">
              {(root ?? []).map((e) => (
                <TreeNode
                  key={e.path}
                  entry={e}
                  projectId={project.id}
                  depth={0}
                  onOpen={(path) => open(path)}
                />
              ))}
              {project.externalFolders.length > 0 && (
                <li className="mt-3 px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  External folders
                </li>
              )}
              {project.externalFolders.map((folder) => (
                <TreeNode
                  key={folder}
                  entry={{
                    name: folder.split(/[\\/]/).filter(Boolean).at(-1) ?? folder,
                    path: folder,
                    type: 'dir',
                    size: null,
                  }}
                  projectId={project.id}
                  depth={0}
                  onOpen={(path) => open(path)}
                />
              ))}
            </ul>
          </ProjectSearch>
        )}
        <p className="mt-2 px-3 text-[11px] text-zinc-500">
          Respects .gitignore; dependency and build folders are hidden.
        </p>
      </PanelSection>
      {viewing &&
        project &&
        (DOCUMENT_FILE.test(viewing.path) ? (
          <DocumentFileViewer
            projectId={project.id}
            path={viewing.path}
            remote={!!project.remote}
            onClose={() => setViewing(null)}
          />
        ) : IMAGE_FILE.test(viewing.path) ? (
          <ImageFileViewer
            projectId={project.id}
            path={viewing.path}
            onClose={() => setViewing(null)}
          />
        ) : (
          <FileViewer
            key={`${viewing.path}:${viewing.line ?? ''}`}
            projectId={project.id}
            path={viewing.path}
            line={viewing.line}
            onClose={() => setViewing(null)}
            onOpenFile={(path, line) => open(path, line)}
          />
        ))}
    </aside>
  );
}

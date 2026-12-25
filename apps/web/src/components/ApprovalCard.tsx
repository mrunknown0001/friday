import type {
  ApprovalDto,
  ApprovalStatus,
  RefactorInfo,
  RefactorMatch,
  RemoteTargetDto,
  RiskLevel,
} from '@friday/shared';
import {
  Check,
  Container,
  Database,
  FileDiff,
  Gauge,
  FileText,
  GitCommitHorizontal,
  GitPullRequestArrow,
  KeyRound,
  Loader2,
  MousePointerClick,
  Package as PackageIcon,
  Server,
  ShieldAlert,
  SquareTerminal,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { displayArgv } from '../lib/format';
import { canAllowSimilar } from '../lib/taskPermission';
import { DiffView } from './DiffView';
import { DocumentActions } from './DocumentActions';
import { Badge, type Tone } from './ui/badge';
import { Button } from './ui/button';

const RISK_TONE: Record<RiskLevel, Tone> = {
  none: 'neutral',
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  critical: 'danger',
};

const STATUS: Record<ApprovalStatus, { label: string; tone: Tone }> = {
  pending: { label: 'awaiting your decision', tone: 'warning' },
  approved: { label: 'approved, running', tone: 'info' },
  rejected: { label: 'rejected', tone: 'neutral' },
  expired: { label: 'expired', tone: 'neutral' },
  cancelled: { label: 'cancelled', tone: 'neutral' },
  executed: { label: 'approved and executed', tone: 'success' },
  failed: { label: 'approved, but failed', tone: 'danger' },
  stale: { label: 'not run: changed after review', tone: 'warning' },
};

const CATEGORY_LABEL: Record<string, string> = {
  file_create: 'Create file',
  file_modify: 'Modify file',
  file_delete: 'Delete / move file',
  shell: 'Run command',
  git: 'Git',
  remote: 'Remote server',
  deployment: 'Production change',
  task_permission: 'Task permission',
  process_control: 'Process',
  browser: 'Browser flow',
  database: 'Database query',
  load_test: 'Load test',
  mcp: 'Connected app',
  mcp_trusted: 'Connected app (allowed)',
};

function LoadTestDetails({ d }: { d: Extract<ApprovalDto['details'], { kind: 'load_test' }> }) {
  const where =
    d.target.environment === 'local'
      ? 'this machine'
      : `${d.target.name ?? d.target.origin} (${d.target.environment})`;
  return (
    <div className="space-y-2 text-xs">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-zinc-500">Target</dt>
        <dd className="text-zinc-100">
          <span className="font-mono">{d.target.origin}</span>{' '}
          <span className="text-zinc-400">({where})</span>
        </dd>
        <dt className="text-zinc-500">Load</dt>
        <dd className="text-zinc-100">
          {d.stages
            ? `ramping: ${d.stages.map((s) => `${s.targetVus} users over ${s.durationSeconds}s`).join(' → ')}`
            : `${d.vus} virtual user${d.vus === 1 ? '' : 's'} for ${d.durationSeconds}s`}
          <span className="text-zinc-500">
            {' '}
            · {d.thinkTimeMs} ms think time · limit {d.limits.maxVus} users,{' '}
            {d.limits.maxDurationSeconds}s
          </span>
        </dd>
        <dt className="text-zinc-500">Thresholds</dt>
        <dd className="text-zinc-300">{d.thresholds.length ? d.thresholds.join(' · ') : 'none'}</dd>
        <dt className="text-zinc-500">Runs with</dt>
        <dd className="text-zinc-300">{d.k6}, on this machine, no usage report</dd>
      </dl>
      <ol
        aria-label="Requests per iteration"
        className="list-decimal space-y-0.5 pl-5 text-zinc-100"
      >
        {d.requests.map((r) => (
          <li key={r.name} className="break-all">
            <span className="font-mono">
              {r.method} {r.url}
            </span>
            {r.expectStatus !== null && (
              <span className="text-zinc-500"> · expects {r.expectStatus}</span>
            )}
            {r.body !== null && (
              <span className="block font-mono text-zinc-400">body: {r.body}</span>
            )}
          </li>
        ))}
      </ol>
      <details>
        <summary className="cursor-pointer text-zinc-400">The k6 script</summary>
        <pre
          aria-label="k6 script"
          className="mt-1 max-h-72 overflow-auto rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.7rem] text-zinc-200"
        >
          {d.script}
        </pre>
      </details>
      {d.riskReasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-amber-200">
          {d.riskReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DatabaseQueryDetails({
  d,
}: {
  d: Extract<ApprovalDto['details'], { kind: 'database_query' }>;
}) {
  const engine = { postgres: 'Postgres', mysql: 'MySQL', sqlite: 'SQLite' }[d.connection.engine];
  return (
    <div className="space-y-2 text-xs">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-zinc-500">Connection</dt>
        <dd className="text-zinc-100">
          <span className="font-mono">{d.connection.name}</span>{' '}
          <span className="text-zinc-400">
            ({engine}, {d.connection.environment})
          </span>
        </dd>
        <dt className="text-zinc-500">Where</dt>
        <dd className="font-mono break-all text-zinc-300">{d.connection.target}</dd>
        {d.credential && (
          <>
            <dt className="text-zinc-500">Credentials</dt>
            <dd className="text-zinc-300">{d.credential} (value not shown)</dd>
          </>
        )}
        <dt className="text-zinc-500">Limits</dt>
        <dd className="text-zinc-300">
          at most {d.maxRows} row{d.maxRows === 1 ? '' : 's'}, {d.timeoutSeconds} s
          {d.estimatedRows !== null && (
            <span className="text-zinc-500">
              {' '}
              · the planner expects about {d.estimatedRows.toLocaleString()} rows
            </span>
          )}
        </dd>
      </dl>
      <pre
        aria-label="SQL"
        className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.75rem] text-zinc-100"
      >
        {d.sql}
      </pre>
      <ul aria-label="Safeguards" className="list-disc space-y-0.5 pl-5 text-zinc-400">
        {d.safeguards.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      {d.riskReasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-amber-200">
          {d.riskReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BrowserFlowDetails({
  d,
}: {
  d: Extract<ApprovalDto['details'], { kind: 'browser_flow' }>;
}) {
  return (
    <div className="space-y-2 text-xs">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-zinc-500">Starts at</dt>
        <dd className="font-mono break-all text-zinc-100">{d.startUrl}</dd>
        <dt className="text-zinc-500">Browser</dt>
        <dd className="text-zinc-300">
          {d.engine}, a fresh {d.width}×{d.height} window with no cookies; other sites are blocked
        </dd>
      </dl>
      <ol aria-label="Steps" className="list-decimal space-y-0.5 pl-5 text-zinc-100">
        {d.steps.map((s, i) => (
          <li key={i} className="break-words">
            {s.description}
          </li>
        ))}
      </ol>
      {d.riskReasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-amber-200">
          {d.riskReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskPermissionDetails({
  d,
}: {
  d: Extract<ApprovalDto['details'], { kind: 'task_permissions' }>;
}) {
  return (
    <div className="space-y-2 text-xs">
      <ol className="list-decimal space-y-0.5 pl-5 text-zinc-300">
        {d.plan.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-zinc-500">May create or edit</dt>
        <dd>
          <ul className="space-y-0.5 font-mono text-zinc-100">
            {d.files.map((f) => (
              <li key={f}>{f.endsWith('/') ? `${f} (anything in this folder)` : f}</li>
            ))}
          </ul>
        </dd>
        <dt className="text-zinc-500">May run</dt>
        <dd>
          {d.commands.length ? (
            <ul className="space-y-0.5 font-mono text-zinc-100">
              {d.commands.map((c) => (
                <li key={c.join('\0')}>$ {displayArgv(c)}</li>
              ))}
            </ul>
          ) : (
            <span className="text-zinc-300">No commands</span>
          )}
          <span className="text-zinc-500">
            {' '}
            Exactly as written, in the project root, without a shell.
          </span>
        </dd>
        {d.sites?.length ? (
          <>
            <dt className="text-zinc-500">Browser flows on</dt>
            <dd>
              <ul className="space-y-0.5 font-mono text-zinc-100">
                {d.sites.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </dd>
          </>
        ) : null}
        <dt className="text-zinc-500">Limits</dt>
        <dd className="text-zinc-300">
          This task only, up to {d.maxActions} actions within {d.minutes} minutes. You can revoke it
          at any time.
        </dd>
      </dl>
      <p className="text-zinc-400">
        Each change is still checked right before it runs, shown in the conversation and can be
        undone. Deleting or moving files, git, remote servers, shell scripts and anything not listed
        here still ask you.
      </p>
    </div>
  );
}

const FORMAT_LABEL = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel', pptx: 'PowerPoint' } as const;

function DocumentDetails({
  d,
  projectId,
  remote,
}: {
  d: Extract<ApprovalDto['details'], { kind: 'document' }>;
  projectId: string | null;
  remote: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <FileText className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
        <span className="font-mono text-zinc-200">{d.path}</span>
        <Badge>{FORMAT_LABEL[d.format]}</Badge>
        <Badge tone={d.change === 'modify' ? 'warning' : 'neutral'}>
          {d.change === 'modify' ? 'replaces the existing file' : 'new file'}
        </Badge>
      </div>
      <p className="text-sm font-medium text-zinc-100">{d.title}</p>
      <ul
        aria-label="Document outline"
        className="space-y-0.5 rounded-md border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-300"
      >
        {d.outline.map((line, i) => (
          <li key={i} className="whitespace-pre-wrap">
            {line}
          </li>
        ))}
      </ul>
      {projectId && <DocumentActions projectId={projectId} path={d.path} remote={remote} />}
    </div>
  );
}

function McpDetails({ d }: { d: Extract<ApprovalDto['details'], { kind: 'mcp' }> }) {
  let host = d.serverUrl;
  try {
    host = new URL(d.serverUrl).host;
  } catch {
    /* shown as configured */
  }
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-zinc-500">App</dt>
        <dd className="text-zinc-200">
          {d.server} <span className="font-mono text-zinc-400">({host})</span>
        </dd>
        <dt className="text-zinc-500">Tool</dt>
        <dd className="font-mono text-zinc-200">
          {d.tool}
          {d.title && <span className="ml-2 font-sans text-zinc-400">{d.title}</span>}
        </dd>
        {d.description && (
          <>
            <dt className="text-zinc-500">The app says</dt>
            <dd className="text-zinc-300">{d.description}</dd>
          </>
        )}
        <dt className="text-zinc-500">Hints</dt>
        <dd className="flex flex-wrap gap-1.5">
          {d.readOnly && <Badge tone="success">read-only</Badge>}
          {d.destructive && <Badge tone="danger">may delete or overwrite</Badge>}
          {d.openWorld && <Badge tone="warning">reaches outside the app</Badge>}
          {!d.readOnly && !d.destructive && !d.openWorld && (
            <span className="text-zinc-400">none given</span>
          )}
        </dd>
      </dl>
      <pre
        aria-label="Exact arguments"
        className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.8rem] text-zinc-100"
      >
        {d.arguments}
      </pre>
      <p className="text-xs text-zinc-400">
        Runs in that app with your account. The app’s hints are its own claims, not guarantees.
      </p>
    </div>
  );
}

function useCountdown(expiresAt: string, active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return Math.max(0, Date.parse(expiresAt) - now);
}

function formatRemaining(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function FileDiffs({
  changes,
}: {
  changes: Extract<ApprovalDto['details'], { kind: 'file_change' }>['changes'];
}) {
  return (
    <div className="space-y-3">
      {changes.map((c) => (
        <div key={`${c.fromPath ?? ''}${c.path}`}>
          <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
            <FileDiff className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
            <span className="font-mono text-zinc-200">
              {c.fromPath ? `${c.fromPath} → ${c.path}` : c.path}
            </span>
            <Badge>{c.change}</Badge>
            <span className="text-emerald-400">+{c.added}</span>
            <span className="text-red-400">−{c.removed}</span>
          </div>
          {c.change !== 'move' && <DiffView diff={c.diff} />}
        </div>
      ))}
    </div>
  );
}

function GitRemoteDetails({ d }: { d: Extract<ApprovalDto['details'], { kind: 'git_remote' }> }) {
  const pr = d.pullRequest;
  const more = d.commitCount - d.commits.length;
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-zinc-500">Remote</dt>
        <dd className="break-all font-mono text-zinc-300">
          {d.remote} · {d.remoteUrl}
        </dd>
        <dt className="text-zinc-500">Push</dt>
        <dd className="text-zinc-300">
          {d.needsPush ? (
            <>
              <span className="font-mono text-zinc-100">{d.branch}</span> →{' '}
              <span className="font-mono text-zinc-100">
                {d.remote}/{d.branch}
              </span>{' '}
              {d.remoteHead ? '(update, fast-forward only)' : '(new branch on the remote)'}
            </>
          ) : (
            'No: the remote branch is already up to date'
          )}
        </dd>
        <dt className="text-zinc-500">Force</dt>
        <dd className="text-zinc-300">Never: a push that would overwrite remote commits fails</dd>
        {pr && (
          <>
            <dt className="text-zinc-500">Pull request</dt>
            <dd className="text-zinc-300">
              <span className="font-mono text-zinc-100">{pr.repo}</span>:{' '}
              <span className="font-mono">{d.branch}</span> into{' '}
              <span className="font-mono text-zinc-100">{pr.base}</span>
              {pr.draft ? ' (draft)' : ''}
            </dd>
          </>
        )}
      </dl>
      {d.needsPush && d.commits.length > 0 && (
        <div>
          <p className="mb-1 text-xs text-zinc-500">
            {d.commitCount} commit{d.commitCount === 1 ? '' : 's'} to push
          </p>
          <ul
            aria-label="Commits to push"
            className="max-h-40 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.8rem]"
          >
            {d.commits.map((c) => (
              <li key={c.sha} className="truncate text-zinc-300">
                <span className="text-zinc-500">{c.sha.slice(0, 8)}</span> {c.subject}
              </li>
            ))}
            {more > 0 && <li className="text-zinc-500">…and {more} more</li>}
          </ul>
        </div>
      )}
      {d.hooks.length > 0 && (
        <p className="text-xs text-amber-300">
          Repository hooks will run before the push: {d.hooks.join(', ')}.
        </p>
      )}
      {pr && (
        <div>
          <p className="mb-1 text-xs text-zinc-500">Title and description, exactly as posted</p>
          <div className="rounded-md border border-zinc-800 bg-zinc-950 p-2">
            <p className="text-sm font-medium text-zinc-100">{pr.title}</p>
            <pre
              aria-label="Pull request description"
              className="mt-1 max-h-64 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[0.8rem] text-zinc-300"
            >
              {pr.body || '(no description)'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

/** Which server a change in a project on an SSH host applies to. */
function OnHost({ r }: { r: RemoteTargetDto }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="Runs on server">
      <Server className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
      <span className="text-zinc-300">On</span>
      <span className="font-mono text-zinc-100">{r.name}</span>
      <span className="font-mono text-zinc-400">
        {r.username}@{r.hostname}
        {r.port !== 22 ? `:${r.port}` : ''}
      </span>
      <Badge
        tone={ENV_TONE[r.environment]}
        className={r.environment === 'production' ? 'uppercase' : ''}
      >
        {r.environment}
      </Badge>
    </div>
  );
}

function Details({ approval, remote }: { approval: ApprovalDto; remote: boolean }) {
  const d = approval.details;
  if (d.kind === 'git') {
    return (
      <div className="space-y-2">
        {d.remote && <OnHost r={d.remote} />}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          <dt className="text-zinc-500">Branch</dt>
          <dd className="font-mono text-zinc-300">{d.branch ?? '(detached HEAD)'}</dd>
          <dt className="text-zinc-500">HEAD</dt>
          <dd className="font-mono text-zinc-300">{d.head?.slice(0, 12) ?? '(no commits)'}</dd>
          {d.newBranch && (
            <>
              <dt className="text-zinc-500">New branch</dt>
              <dd className="font-mono text-zinc-100">{d.newBranch}</dd>
            </>
          )}
          <dt className="text-zinc-500">Push</dt>
          <dd className="text-zinc-300">
            {d.remote ? 'No: the commit stays on the server' : 'No: nothing leaves this machine'}
          </dd>
        </dl>
        {d.message !== null && (
          <pre
            aria-label="Commit message"
            className="whitespace-pre-wrap rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.8rem] text-zinc-100"
          >
            {d.message}
          </pre>
        )}
        {d.hooks.length > 0 && (
          <p className="text-xs text-amber-300">
            Repository hooks will run during the commit: {d.hooks.join(', ')}.
          </p>
        )}
        {d.files.length > 0 && <FileDiffs changes={d.files} />}
      </div>
    );
  }
  if (d.kind === 'file_change')
    return d.refactor || d.remote ? (
      <div className="space-y-2">
        {d.remote && <OnHost r={d.remote} />}
        {d.refactor && <RefactorSummary r={d.refactor} />}
        <FileDiffs changes={d.changes} />
      </div>
    ) : (
      <FileDiffs changes={d.changes} />
    );
  if (d.kind === 'remote') return <RemoteDetails d={d} />;
  if (d.kind === 'saved_action') return <SavedActionDetails d={d} />;
  if (d.kind === 'compose') return <ComposeDetails d={d} />;
  if (d.kind === 'dependency_upgrade') return <DependencyUpgradeDetails d={d} />;
  if (d.kind === 'git_remote') return <GitRemoteDetails d={d} />;
  if (d.kind === 'task_permissions') return <TaskPermissionDetails d={d} />;
  if (d.kind === 'browser_flow') return <BrowserFlowDetails d={d} />;
  if (d.kind === 'database_query') return <DatabaseQueryDetails d={d} />;
  if (d.kind === 'load_test') return <LoadTestDetails d={d} />;
  if (d.kind === 'mcp') return <McpDetails d={d} />;
  if (d.kind === 'document')
    return (
      <DocumentDetails
        d={d}
        projectId={approval.status === 'executed' ? approval.projectId : null}
        remote={remote}
      />
    );
  const shown = d.argv ? displayArgv(d.argv) : (d.shellCommand ?? '');
  return (
    <div className="space-y-2">
      {d.remote && <OnHost r={d.remote} />}
      {d.tests && <TestsInfo t={d.tests} />}
      <pre
        aria-label="Exact command"
        className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.8rem] text-zinc-100"
      >
        <span className="select-none text-zinc-500">{d.remote ? `${d.remote.name}$ ` : '$ '}</span>
        {shown}
      </pre>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-zinc-500">Working directory</dt>
        <dd className="font-mono text-zinc-300">{d.cwd}</dd>
        <dt className="text-zinc-500">Shell</dt>
        <dd className="text-zinc-300">
          {d.shell
            ? d.remote
              ? 'Yes: interpreted by sh on the server'
              : 'Yes: interpreted by /bin/sh'
            : 'No: program run directly with these arguments'}
        </dd>
        <dt className="text-zinc-500">Runs</dt>
        {d.sandbox ? (
          <dd className="text-emerald-300">
            In a container: <code className="font-mono">{d.sandbox.image}</code>,{' '}
            {d.sandbox.network === 'none' ? 'no network' : 'outbound network allowed'}, only the
            project folder mounted (writable)
            {d.sandbox.gitReadOnly ? ', .git read-only' : ''}
            {d.sandbox.hiddenCredentials
              ? `, ${d.sandbox.hiddenCredentials} credential file${d.sandbox.hiddenCredentials === 1 ? '' : 's'} hidden`
              : ''}
            {d.sandbox.ports?.length
              ? `, port${d.sandbox.ports.length === 1 ? '' : 's'} ${d.sandbox.ports.join(', ')} published on 127.0.0.1`
              : ''}
          </dd>
        ) : d.remote ? (
          <dd className="text-amber-200">
            On {d.remote.name}, as {d.remote.username}, in the project folder there
          </dd>
        ) : (
          <dd className="text-zinc-300">On this machine, as your user (not sandboxed)</dd>
        )}
        {d.background ? (
          <>
            <dt className="text-zinc-500">Duration</dt>
            <dd className="text-amber-200">
              Keeps running in the background as “{d.background.name}” until you stop it (Processes
              panel) or Friday quits
            </dd>
          </>
        ) : (
          <>
            <dt className="text-zinc-500">Timeout</dt>
            <dd className="text-zinc-300">{d.timeoutSeconds}s</dd>
          </>
        )}
        <dt className="text-zinc-500">Network</dt>
        <dd className={d.network ? 'text-amber-300' : 'text-zinc-300'}>
          {d.network ? 'Likely' : 'Not expected'}
          {d.sandbox?.network === 'none' ? ' (the container has none)' : ''}
        </dd>
        <dt className="text-zinc-500">Environment</dt>
        <dd className="font-mono text-zinc-400">{d.env.join(' ')}</dd>
      </dl>
      {d.riskReasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-200/90">
          {d.riskReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MatchList({ title, items }: { title: string; items: RefactorMatch[] }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-1 text-xs font-medium text-zinc-400">{title}</h3>
      <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950 p-2 text-xs">
        {items.map((m) => (
          <li key={`${m.path}:${m.line}:${m.reason}`}>
            <span className="font-mono text-zinc-300">
              {m.path}:{m.line}
            </span>{' '}
            <span className="text-zinc-500">{m.reason}</span>
            <div className="truncate font-mono text-zinc-400" title={m.text}>
              {m.text}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What a rename or move changes, and the matches it leaves alone. */
function RefactorSummary({ r }: { r: RefactorInfo }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-zinc-300">
        {r.kind === 'rename' ? (
          <>
            Renames <code className="font-mono text-zinc-100">{r.symbol}</code> (defined at{' '}
            <span className="font-mono">{r.definition}</span>) to{' '}
            <code className="font-mono text-zinc-100">{r.target}</code>: {r.changed} occurrence
            {r.changed === 1 ? '' : 's'} Friday tied to the definition through imports or the same
            file.
          </>
        ) : (
          <>
            Moves <code className="font-mono text-zinc-100">{r.symbol}</code> from{' '}
            <span className="font-mono">{r.definition}</span> to{' '}
            <span className="font-mono">{r.target}</span>
            {r.changed ? `, updating ${r.changed} import${r.changed === 1 ? '' : 's'}` : ''}.
          </>
        )}
      </p>
      {r.notes.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-200/90">
          {r.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {r.included.length > 0 && (
        <MatchList title="Also changed: uncertain matches the model checked" items={r.included} />
      )}
      {r.notChanged.length > 0 && (
        <MatchList
          title={
            r.kind === 'rename'
              ? 'Left unchanged: may be a different symbol'
              : 'Not updated: check these by hand'
          }
          items={r.notChanged}
        />
      )}
    </div>
  );
}

const listed = (files: string[]) =>
  files.slice(0, 6).join(', ') + (files.length > 6 ? `, and ${files.length - 6} more` : '');

/** What a run_tests approval tests, and what Friday does around the command. */
function TestsInfo({
  t,
}: {
  t: NonNullable<Extract<ApprovalDto['details'], { kind: 'command' }>['tests']>;
}) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
      <dt className="text-zinc-500">Tests</dt>
      <dd className="text-zinc-200">
        {t.framework} in{' '}
        {t.suite === '.' ? 'the project root' : <span className="font-mono">{t.suite}</span>}:{' '}
        {t.scope === 'changed'
          ? t.testFiles.length
            ? `${t.testFiles.length} test file${t.testFiles.length === 1 ? '' : 's'} related to the changes`
            : `the tests ${t.framework} finds related to the changes`
          : t.scope === 'files'
            ? 'the chosen test files'
            : 'the whole suite'}
        {t.nameFilter ? `, names matching “${t.nameFilter}”` : ''}
      </dd>
      {t.changedFiles.length > 0 && (
        <>
          <dt className="text-zinc-500">Changed files</dt>
          <dd className="font-mono text-zinc-400">{listed(t.changedFiles)}</dd>
        </>
      )}
      {t.testFiles.length > 0 && (
        <>
          <dt className="text-zinc-500">Test files</dt>
          <dd className="font-mono text-zinc-400">{listed(t.testFiles)}</dd>
        </>
      )}
      {t.framework === 'playwright' && (
        <>
          <dt className="text-zinc-500">Web server</dt>
          <dd className="text-zinc-300">
            {t.webServer ? (
              <>
                Playwright starts <span className="font-mono">{t.webServer}</span> first (webServer
                in its config), unless it reuses one already running
              </>
            ) : (
              'None in the config: the app must already be running'
            )}
          </dd>
        </>
      )}
      <dt className="text-zinc-500">Report</dt>
      <dd className="text-zinc-300">
        Written to a temporary folder outside the project, read by Friday, then deleted
        {t.coverage ? '; coverage is measured too' : ''}
        {t.framework === 'playwright'
          ? '. Screenshots and traces of failures stay in the project’s test-results folder'
          : ''}
      </dd>
      {t.retryFailures && (
        <>
          <dt className="text-zinc-500">If tests fail</dt>
          <dd className="text-zinc-300">
            {t.framework === 'playwright'
              ? 'Playwright retries each failed test once in the same run, to tell flaky tests from real failures'
              : 'The failed tests run once more, with the same command limited to them, to tell flaky tests from real failures'}
          </dd>
        </>
      )}
    </dl>
  );
}

/** Every step of a saved action, exactly as it will run. */
function SavedActionDetails({
  d,
}: {
  d: Extract<ApprovalDto['details'], { kind: 'saved_action' }>;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-zinc-300">
        Saved action <span className="font-medium text-zinc-100">“{d.action.name}”</span>, defined
        by you in Project settings (declared risk: {d.action.risk})
        {d.action.description ? `: ${d.action.description}` : '.'}
      </p>
      <ol aria-label="Steps" className="space-y-2">
        {d.steps.map((s, i) => (
          <li key={i} className="rounded-md border border-zinc-800 bg-zinc-950/60 p-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-zinc-500">{i + 1}.</span>
              <span className="font-medium text-zinc-100">{s.title}</span>
              {s.where.kind === 'local' ? (
                <Badge tone="neutral">
                  {s.where.sandbox ? `container ${s.where.sandbox.image}` : 'this machine'} ·{' '}
                  {s.where.cwd === '.' ? 'project root' : s.where.cwd}
                </Badge>
              ) : (
                <Badge tone={ENV_TONE[s.where.host.environment] ?? 'neutral'}>
                  {s.where.host.name} · {s.where.host.environment}
                </Badge>
              )}
              <span className="text-zinc-500">up to {s.timeoutSeconds}s</span>
              {s.continueOnError && <span className="text-zinc-500">· continues if it fails</span>}
            </div>
            {s.where.kind === 'ssh' && (
              <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                {s.where.host.username}@{s.where.host.hostname}:{s.where.host.port}
              </p>
            )}
            <pre
              aria-label={`Command of step ${i + 1}`}
              className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.8rem] text-zinc-100"
            >
              <span className="select-none text-zinc-500">$ </span>
              {s.command}
            </pre>
            {s.riskReasons.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-amber-200/90">
                {s.riskReasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <p className="text-xs text-zinc-400">
        Steps run in order. The run stops at the first step that fails, unless that step is marked
        to continue.
        {d.productionHosts.length > 0 &&
          ` It touches production (${d.productionHosts.join(', ')}).`}
      </p>
    </div>
  );
}

const CHANGE_TONE: Record<string, Tone> = {
  patch: 'neutral',
  minor: 'info',
  major: 'warning',
  downgrade: 'warning',
};

function age(days: number | null): string {
  if (days === null) return 'release date unknown';
  if (days < 1) return 'released today';
  if (days < 60) return `${days} days old`;
  if (days < 730) return `${Math.round(days / 30)} months old`;
  return `${Math.round(days / 365)} years old`;
}

function DependencyUpgradeDetails({
  d,
}: {
  d: Extract<ApprovalDto['details'], { kind: 'dependency_upgrade' }>;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-zinc-300">
        {d.ecosystem === 'npm' ? 'npm' : 'Composer'} dependencies in{' '}
        <code className="font-mono text-zinc-100">
          {d.folder === '.' ? 'the project root' : d.folder}
        </code>
        . Versions must be at least {d.minAgeDays} days old unless marked.
      </p>
      <ul aria-label="Packages" className="space-y-1.5">
        {d.packages.map((p) => (
          <li
            key={`${p.workspace ?? ''}:${p.name}`}
            className="rounded-md border border-zinc-800 bg-zinc-950/60 p-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-mono font-medium text-zinc-100">{p.name}</span>
              <span className="font-mono text-zinc-300">
                {p.from} → {p.to}
              </span>
              <Badge tone={CHANGE_TONE[p.change] ?? 'neutral'}>{p.change}</Badge>
              {p.dev && <Badge tone="neutral">dev</Badge>}
              {p.workspace && <span className="font-mono text-zinc-500">{p.workspace}</span>}
              <span className={p.recent ? 'text-amber-300' : 'text-zinc-500'}>
                {age(p.ageDays)}
                {p.recent && ` (under ${d.minAgeDays} days)`}
              </span>
              {(p.specBefore !== p.from || p.specAfter !== p.to) && (
                <span className="ml-auto font-mono text-zinc-500" title="In the manifest">
                  {p.specBefore} → {p.specAfter}
                </span>
              )}
            </div>
            {p.fixes.length > 0 && (
              <p className="mt-1 text-emerald-300">
                Fixes: {p.fixes.map((a) => `${a.severity} ${a.title}`).join('; ')}
              </p>
            )}
            {p.remaining.length > 0 && (
              <p className="mt-1 text-red-300">
                Still affected: {p.remaining.map((a) => `${a.severity} ${a.title}`).join('; ')}
              </p>
            )}
            {p.breaking.length > 0 && (
              <div className="mt-1">
                <p className="text-amber-200">
                  From the release notes{p.repo ? ` (${p.repo})` : ''}, third-party text:
                </p>
                <ul
                  aria-label={`Breaking changes in ${p.name}`}
                  className="list-disc pl-5 text-zinc-300"
                >
                  {p.breaking.map((l, i) => (
                    <li key={i} className="break-words">
                      {l}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {p.breaking.length === 0 && p.change !== 'patch' && (
              <p className="mt-1 text-zinc-500">
                {p.notesError
                  ? `Release notes not checked: ${p.notesError}.`
                  : 'No breaking changes mentioned in the release notes.'}
              </p>
            )}
          </li>
        ))}
      </ul>
      {d.commands.map((argv, i) => (
        <pre
          key={i}
          aria-label={d.commands.length > 1 ? `Command ${i + 1}` : 'Exact command'}
          className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.8rem] text-zinc-100"
        >
          <span className="select-none text-zinc-500">$ </span>
          {displayArgv(argv)}
        </pre>
      ))}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-zinc-500">Runs</dt>
        <dd className={d.sandbox ? 'text-emerald-300' : 'text-zinc-300'}>
          {d.sandbox
            ? `In the project container (${d.sandbox.image}${d.sandbox.network === 'none' ? ', no network' : ''})`
            : 'On this machine, as your user'}
        </dd>
        <dt className="text-zinc-500">Changes</dt>
        <dd className="font-mono text-zinc-300">{d.files.join(', ')}</dd>
      </dl>
      {d.riskReasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-200/90">
          {d.riskReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const COMPOSE_VERB: Record<string, string> = {
  up: 'Create and start',
  start: 'Start',
  stop: 'Stop',
  restart: 'Restart',
  down: 'Stop and remove',
};

function ComposeDetails({ d }: { d: Extract<ApprovalDto['details'], { kind: 'compose' }> }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-zinc-300">
        {COMPOSE_VERB[d.action]} services of compose project{' '}
        <code className="font-mono text-zinc-100">{d.project}</code> from{' '}
        {d.files.map((f, i) => (
          <span key={f}>
            {i > 0 && ' + '}
            <code className="font-mono text-zinc-100">{f}</code>
          </span>
        ))}
        . Only this project's own containers are affected.
      </p>
      <ul aria-label="Services" className="space-y-1">
        {d.services.map((s) => (
          <li
            key={s.name}
            className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-zinc-800 bg-zinc-950/60 px-2 py-1 text-xs"
          >
            <span className="font-medium text-zinc-100">{s.name}</span>
            <code className="font-mono text-zinc-400">{s.image}</code>
            {s.dependency && <Badge tone="neutral">dependency</Badge>}
            {s.build && <Badge tone="neutral">has build</Badge>}
            {s.ports.length > 0 && (
              <span className="font-mono text-zinc-500">{s.ports.join(', ')}</span>
            )}
            <span className="ml-auto text-zinc-500">now: {s.state}</span>
          </li>
        ))}
      </ul>
      <pre
        aria-label="Exact command"
        className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.8rem] text-zinc-100"
      >
        <span className="select-none text-zinc-500">$ </span>
        {displayArgv(d.argv)}
      </pre>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        {d.action === 'up' && (
          <>
            <dt className="text-zinc-500">Images</dt>
            <dd className={d.pull === 'never' && !d.build ? 'text-zinc-300' : 'text-amber-200'}>
              {d.pull === 'never'
                ? 'Not pulled'
                : d.pull === 'missing'
                  ? 'Pulled when not on this machine'
                  : 'Pulled from their registries'}
              {d.build ? '; services with a build section are built' : '; nothing is built'}
            </dd>
          </>
        )}
        {d.waitSeconds > 0 && (
          <>
            <dt className="text-zinc-500">Afterwards</dt>
            <dd className="text-zinc-300">
              Waits up to {d.waitSeconds}s for the services to be running and healthy, then checks
              their published ports
            </dd>
          </>
        )}
      </dl>
      {d.removeVolumes && (
        <div className="rounded-md border border-red-900/70 bg-red-950/30 p-2 text-xs text-red-200">
          <p className="font-medium">Deleted, with all their data:</p>
          <ul aria-label="Volumes deleted" className="mt-1 list-disc pl-5 font-mono">
            {d.volumes.map((v) => (
              <li key={v.name}>
                {v.name}
                {!v.exists && (
                  <span className="font-sans text-red-300/70"> (does not exist yet)</span>
                )}
              </li>
            ))}
            {d.anonymousVolumes > 0 && (
              <li className="font-sans">
                {d.anonymousVolumes} anonymous volume{d.anonymousVolumes === 1 ? '' : 's'} of the
                containers
              </li>
            )}
            {!d.volumes.length && !d.anonymousVolumes && (
              <li className="font-sans">No volumes exist for this project.</li>
            )}
          </ul>
        </div>
      )}
      {d.warnings.length > 0 && (
        <ul
          aria-label="Compose warnings"
          className="list-disc space-y-0.5 pl-5 text-xs text-amber-200/90"
        >
          {d.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {d.riskReasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-200/90">
          {d.riskReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ENV_TONE: Record<string, Tone> = {
  development: 'neutral',
  staging: 'warning',
  production: 'danger',
};

function RemoteDetails({ d }: { d: Extract<ApprovalDto['details'], { kind: 'remote' }> }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Server className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
        <span className="font-mono text-zinc-100">{d.host.name}</span>
        <span className="font-mono text-zinc-400">
          {d.host.username}@{d.host.hostname}:{d.host.port}
        </span>
        <Badge
          tone={ENV_TONE[d.host.environment]}
          className={d.host.environment === 'production' ? 'uppercase' : ''}
        >
          {d.host.environment}
        </Badge>
      </div>
      <pre
        aria-label="Exact command"
        className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[0.8rem] text-zinc-100"
      >
        <span className="select-none text-zinc-500">{d.host.name}$ </span>
        {d.command}
      </pre>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-zinc-500">Expected impact</dt>
        <dd className="text-zinc-200">{d.expectedImpact}</dd>
        <dt className="text-zinc-500">Downtime</dt>
        <dd className="text-zinc-200">{d.downtime}</dd>
        <dt className="text-zinc-500">Rollback</dt>
        <dd className="text-zinc-200">{d.rollback}</dd>
        <dt className="text-zinc-500">Verification</dt>
        <dd className="text-zinc-200">{d.verification}</dd>
        <dt className="text-zinc-500">Runs via</dt>
        <dd className="text-zinc-300">
          SSH, through the remote user's shell, up to {d.timeoutSeconds}s
        </dd>
      </dl>
      {d.riskReasons.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-amber-200/90">
          {d.riskReasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface ApprovalCardProps {
  approval: ApprovalDto;
  onDecide: (
    decision: 'approve' | 'reject',
    note?: string,
    confirmation?: string,
    allowSimilar?: boolean,
  ) => Promise<void>;
  onCancelRun?: (() => void) | undefined;
  /** Compact read-only view (inside tool history). */
  compact?: boolean;
  /** The project is on an SSH host: local-only actions are unavailable. */
  remote?: boolean;
}

export function ApprovalCard({
  approval,
  onDecide,
  onCancelRun,
  compact,
  remote = false,
}: ApprovalCardProps) {
  const pending = approval.status === 'pending';
  const remaining = useCountdown(approval.expiresAt, pending);
  const expired = pending && remaining <= 0;
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [typed, setTyped] = useState('');
  const similar = canAllowSimilar(approval);
  const [allowSimilar, setAllowSimilar] = useState(false);
  const confirmed =
    !approval.confirmationRequired || typed.trim() === approval.confirmationRequired;
  const status = expired ? STATUS.expired : STATUS[approval.status];
  const Icon =
    approval.details.kind === 'command'
      ? SquareTerminal
      : approval.details.kind === 'git'
        ? GitCommitHorizontal
        : approval.details.kind === 'git_remote'
          ? GitPullRequestArrow
          : approval.details.kind === 'task_permissions'
            ? KeyRound
            : approval.details.kind === 'compose'
              ? Container
              : approval.details.kind === 'dependency_upgrade'
                ? PackageIcon
                : approval.details.kind === 'browser_flow'
                  ? MousePointerClick
                  : approval.details.kind === 'database_query'
                    ? Database
                    : approval.details.kind === 'load_test'
                      ? Gauge
                      : ShieldAlert;

  const decide = async (decision: 'approve' | 'reject') => {
    setBusy(decision);
    try {
      await onDecide(
        decision,
        decision === 'reject' && note.trim() ? note.trim() : undefined,
        decision === 'approve' && approval.confirmationRequired ? typed.trim() : undefined,
        decision === 'approve' && similar !== null && allowSimilar ? true : undefined,
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      // Only the actionable card is a named region; compact history views are plain content.
      aria-label={compact ? undefined : `Approval request: ${approval.title}`}
      className={
        compact
          ? 'space-y-2 p-2'
          : 'space-y-3 rounded-lg border border-amber-800/60 bg-zinc-900 p-4 shadow-lg shadow-black/30'
      }
    >
      {!compact && (
        <header className="flex flex-wrap items-center gap-2">
          <Icon className="h-4 w-4 text-amber-400" aria-hidden />
          <h2 className="text-sm font-semibold text-zinc-100">{approval.title}</h2>
          <Badge tone={RISK_TONE[approval.risk]}>{approval.risk} risk</Badge>
          <Badge>{CATEGORY_LABEL[approval.category] ?? approval.category}</Badge>
          <Badge tone={status.tone} className="ml-auto">
            {status.label}
          </Badge>
        </header>
      )}
      {!compact && <p className="text-sm text-zinc-300">{approval.summary}</p>}
      {approval.reason && (
        <p className="text-xs text-zinc-400">
          <span className="font-medium text-zinc-300">Friday’s stated reason:</span>{' '}
          {approval.reason}
        </p>
      )}
      <Details approval={approval} remote={remote} />
      {approval.decisionNote && !pending && (
        <p className="text-xs text-zinc-400">
          <span className="font-medium text-zinc-300">Note:</span> {approval.decisionNote}
        </p>
      )}
      {approval.resultSummary && (
        <p className="text-xs text-zinc-400">
          <span className="font-medium text-zinc-300">Result:</span> {approval.resultSummary}
        </p>
      )}

      {pending && !compact && (
        <div className="space-y-2 border-t border-zinc-800 pt-3">
          {similar && !rejecting && (
            <label className="flex items-start gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                className="mt-0.5 accent-sky-500"
                checked={allowSimilar}
                onChange={(e) => setAllowSimilar(e.target.checked)}
              />
              <span>
                {similar === 'files'
                  ? 'Also allow further edits to these files for this task without asking.'
                  : similar === 'site' && approval.details.kind === 'browser_flow'
                    ? `Also allow more browser flows on ${approval.details.origin} for this task without asking.`
                    : 'Also allow re-running this exact command for this task without asking.'}{' '}
                <span className="text-zinc-500">
                  {similar === 'site'
                    ? 'Each flow and its steps are still shown here; up to 20 actions within 30 minutes; you can revoke it.'
                    : 'Each one is still checked, shown and undoable; up to 20 actions within 30 minutes; you can revoke it.'}
                </span>
              </span>
            </label>
          )}
          {approval.confirmationRequired && !rejecting && (
            <div className="rounded-md border border-red-900/70 bg-red-950/30 p-2">
              <label htmlFor={`confirm-${approval.id}`} className="mb-1 block text-xs text-red-200">
                {approval.details.kind === 'compose' ? (
                  <>
                    This <strong>deletes volumes</strong> and their data. Type the project name
                  </>
                ) : (
                  <>
                    This affects <strong>production</strong>. Type
                  </>
                )}{' '}
                <code className="font-mono">{approval.confirmationRequired}</code> to enable
                approval.
              </label>
              <input
                id={`confirm-${approval.id}`}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-md border border-red-900 bg-zinc-950 px-2 py-1 font-mono text-sm outline-none focus:border-red-600"
              />
            </div>
          )}
          {rejecting && (
            <div>
              <label htmlFor={`note-${approval.id}`} className="mb-1 block text-xs text-zinc-400">
                Optional note for Friday (what to do instead)
              </label>
              <textarea
                id={`note-${approval.id}`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                maxLength={2000}
                className="w-full resize-none rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-sky-500"
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {rejecting ? (
              <>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void decide('reject')}
                  disabled={busy !== null}
                >
                  {busy === 'reject' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <X className="h-3.5 w-3.5" />
                  )}
                  Confirm reject
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setRejecting(false)}
                  disabled={busy !== null}
                >
                  Back
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void decide('approve')}
                  disabled={busy !== null || expired || !confirmed}
                >
                  {busy === 'approve' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {similar && allowSimilar ? 'Approve' : 'Approve once'}
                </Button>
                <Button
                  size="sm"
                  onClick={() => setRejecting(true)}
                  disabled={busy !== null || expired}
                >
                  <X className="h-3.5 w-3.5" /> Reject
                </Button>
                {onCancelRun && (
                  <Button size="sm" variant="ghost" onClick={onCancelRun} disabled={busy !== null}>
                    Cancel run
                  </Button>
                )}
              </>
            )}
            <span className="ml-auto text-xs text-zinc-500" aria-live="off">
              {expired ? 'Expired' : `Expires in ${formatRemaining(remaining)}`}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

// Type-only contract between the Friday server and web client.
// Keep this file free of runtime code so it can be imported with `import type`.

export type ProviderErrorKind =
  | 'not_configured'
  | 'auth'
  | 'permission'
  | 'rate_limit'
  | 'quota'
  | 'timeout'
  | 'network'
  | 'bad_request'
  | 'model_not_found'
  | 'unsupported'
  | 'server'
  /** NoTokenLimit could not get an answer from the model's own provider (an outage on its side). */
  | 'upstream'
  | 'malformed'
  | 'cancelled'
  | 'unknown';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    retryable?: boolean;
  };
}

/** Model providers Friday can use; each needs its own API key in the server's .env. */
export type ProviderId = 'notokenlimit' | 'anthropic' | 'openai' | 'openrouter' | 'gemini' | '7api';

export interface ModelInfo {
  /** NoTokenLimit models keep their plain id; other providers' are prefixed ("anthropic:…"). */
  id: string;
  name?: string;
  description?: string;
  tier?: string;
  provider?: ProviderId;
  /** What the provider's own list says (7API reports these): context window in tokens. */
  contextWindow?: number;
  /** ...and whether the model accepts images. */
  imageInput?: boolean;
}

/** A provider in Settings: whether its key is set (never the key itself). */
export interface ProviderStatusDto {
  id: ProviderId;
  label: string;
  configured: boolean;
  /** The .env variable that holds its key. */
  envVar: string;
  baseUrl: string;
}

/** GET /api/provider/models: every configured provider's models, and the ones that failed. */
export interface ModelListDto {
  models: ModelInfo[];
  errors: Array<{ provider: ProviderId; message: string }>;
}

export type CapabilityState = 'unknown' | 'supported' | 'unsupported';

export interface ModelCapabilities {
  model: string;
  streaming: CapabilityState;
  toolCalling: CapabilityState;
  /** Whether the model accepts images (attachments, view_image). */
  imageInput: CapabilityState;
  /** Context window in tokens. `contextWindowSource` says whether it was assumed or configured. */
  contextWindow: number;
  contextWindowSource: 'assumed' | 'listed' | 'configured';
  probedAt: string | null;
  notes: string | null;
}

export interface SettingsDto {
  model: string | null;
  modelSource: 'settings' | 'env' | 'none';
  /** At least one provider has a key. */
  apiKeyConfigured: boolean;
  providers: ProviderStatusDto[];
  /** Absolute path of the file the server reads NTL_* settings from. */
  envFile: string;
  baseUrl: string;
  timeoutMs: number;
  maxRetries: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  model: string | null;
  latencyMs: number;
  modelListed: boolean | null;
  reply?: string;
  error?: { kind: ProviderErrorKind; message: string };
}

export interface ProviderCallDto {
  id: number;
  createdAt: string;
  model: string;
  operation: string;
  status: 'ok' | 'error' | 'cancelled';
  errorKind: ProviderErrorKind | null;
  durationMs: number;
  attempts: number;
  inputTokens: number | null;
  outputTokens: number | null;
  /** The provider reported no token counts; these are Friday's estimate. */
  tokensEstimated: boolean;
}

/** A user-entered price for a model, in US dollars per million tokens. */
export interface ModelPrice {
  input: number;
  output: number;
}

export interface UsageTotals {
  /** Model requests (chat, summaries, probes, connection tests); model listings are not counted. */
  calls: number;
  errors: number;
  /** Calls whose token counts are Friday's estimate (the provider reported none). */
  estimatedCalls: number;
  /** Calls with no token counts at all: failed ones, and those recorded before Friday estimated. */
  callsWithoutTokens: number;
  inputTokens: number;
  outputTokens: number;
  /** Part of inputTokens the provider served from its prompt cache (when it reports it). */
  cachedInputTokens: number;
  /** Time spent waiting for the model. */
  durationMs: number;
  /** Estimated from the prices entered in Settings; null when none of the calls has a price. */
  cost: number | null;
}

/** Token optimization: Standard (core tools, shrunk history, capped context) or Off. */
export type TokenOptimization = 'standard' | 'off';

/**
 * Where chat requests' input tokens went, from Friday's own estimates (pessimistic, ~3.5
 * characters per token), next to what the provider counted.
 */
export interface ContextUsageDto {
  requests: number;
  system: number;
  tools: number;
  /** User and assistant messages, plus the summary of earlier conversation. */
  history: number;
  toolResults: number;
  /** The same requests without token optimization. */
  baseline: number;
  /** As counted by the provider (or estimated when it reports nothing). */
  inputTokens: number;
  cachedInputTokens: number;
}

export interface UsageSummaryDto {
  days: number;
  /** Start of the range (UTC), the local midnight `days - 1` days ago. */
  since: string;
  totals: UsageTotals;
  /** One entry per local day in the range, oldest first, including days without calls. */
  byDay: Array<UsageTotals & { day: string }>;
  byModel: Array<UsageTotals & { model: string }>;
  /** The conversations that used the most tokens, at most 20. */
  bySession: Array<UsageTotals & { sessionId: string; title: string | null; deleted: boolean }>;
  /** Calls made outside a conversation: capability probes and connection tests. */
  outsideSessions: UsageTotals;
  prices: Record<string, ModelPrice>;
  /** Chat requests recorded with a breakdown (since token optimization was added). */
  context: ContextUsageDto;
  /** The latest runs with a breakdown, newest first, at most 10. */
  recentRuns: Array<
    ContextUsageDto & {
      runId: string;
      sessionId: string | null;
      title: string | null;
      startedAt: string;
    }
  >;
  optimization: TokenOptimization;
}

export interface ProjectDto {
  id: string;
  name: string;
  rootPath: string;
  createdAt: string;
  lastOpenedAt: string | null;
  /** False if the folder no longer exists or is no longer a directory. */
  available: boolean;
  /** Where run_command executes for this project; null = on this machine. */
  sandbox: SandboxSettings | null;
  /** Set when this project is a git worktree Friday made for one task. */
  worktree: WorktreeInfo | null;
  /**
   * Folders outside the project the user authorized: the agent reads them by absolute path, and
   * every write there needs its own approval.
   */
  externalFolders: string[];
  /**
   * Set for a project in a folder on an SSH host: its files, searches, commands and git run on
   * that server over SSH. rootPath is then the folder's path on the server.
   */
  remote: RemoteTargetDto | null;
}

/** An SSH host a project or an approval is on (from Settings → SSH hosts). */
export interface RemoteTargetDto {
  hostId: string;
  name: string;
  hostname: string;
  port: number;
  username: string;
  environment: HostEnvironment;
}

/** Folders on an SSH host, for choosing a project folder there. */
export interface RemoteFolderListDto {
  path: string;
  home: string;
  folders: string[];
}

/** A git worktree for one task: its own folder and branch, made from the parent project's HEAD. */
export interface WorktreeInfo {
  parentId: string;
  branch: string;
  /** The commit it started from, and the branch the parent was on then (null if detached). */
  base: string;
  baseBranch: string | null;
  /** Dependency folders symlinked from the parent checkout (node_modules, vendor, .venv). */
  linked: string[];
  status: 'active' | 'accepted' | 'discarded';
  outcome: {
    mode: 'merge' | 'squash' | 'branch' | 'discard';
    /** Merge: the branch it went into. Branch: the branch kept. */
    branch: string | null;
    /** The resulting commit (merge or squash), or the branch's last commit. */
    commit: string | null;
    at: string;
  } | null;
  createdAt: string;
}

/** What accepting or discarding a worktree would do, for the dialogs. */
export interface WorktreeStatusDto {
  project: ProjectDto;
  /** Commits on the worktree branch since it started, newest first. */
  commits: Array<{ sha: string; subject: string }>;
  /** Files changed in the worktree but not committed yet (committed automatically on accept). */
  uncommitted: Array<{ path: string; status: string }>;
  /** The parent checkout: its current branch, and whether it has uncommitted changes to tracked files. */
  target: { branch: string | null; head: string | null; dirty: string[] };
  /** False while a task in this worktree is still running. */
  idle: boolean;
}

/** Run a project's commands in a throwaway Docker container instead of on this machine. */
export interface SandboxSettings {
  enabled: boolean;
  /** Docker image, e.g. "node:22-bookworm-slim". Must already be present locally. */
  image: string;
  /** "none": no network at all (default); "bridge": Docker's default outbound network. */
  network: 'none' | 'bridge';
}

export interface SandboxStatusDto {
  /** Docker server version, or null if Docker is not reachable. */
  docker: string | null;
  /** Image suggested for the project's stack. */
  suggestedImage: string;
  /** Whether the configured (or suggested) image is present locally. */
  imagePresent: boolean | null;
}

export interface ProjectOverviewDto {
  project: ProjectDto;
  stack: string[];
  packageManagers: string[];
  manifests: string[];
  isGitRepo: boolean;
}

/** GET /api/projects/:id/search: matching lines, grouped by the caller. */
export interface SearchResultDto {
  matches: Array<{ path: string; line: number; text: string }>;
  /** More matched than shown (or the search stopped at its time limit). */
  truncated: boolean;
  /** ripgrep when installed, otherwise Friday's own search. */
  engine: 'ripgrep' | 'builtin' | 'grep';
}

export interface TreeEntryDto {
  name: string;
  path: string;
  type: 'file' | 'dir' | 'symlink';
  size: number | null;
}

export interface FileViewDto {
  path: string;
  size: number;
  binary: boolean;
  tooLarge: boolean;
  content: string | null;
  language: string | null;
}

export interface SystemInfoDto {
  ripgrep: string | null;
  platform: string;
  node: string;
  agentLimits: AgentLimitsDto;
}

export interface AgentLimitsDto {
  maxIterations: number;
  maxToolCalls: number;
  maxToolOutputChars: number;
  toolTimeoutMs: number;
  maxConsecutiveToolFailures: number;
}

export type PermissionCategory =
  | 'read_only'
  | 'agent_state'
  | 'file_create'
  | 'file_modify'
  | 'file_delete'
  | 'shell'
  | 'network'
  | 'git'
  | 'remote'
  | 'database'
  | 'deployment'
  | 'task_permission'
  | 'process_control'
  /** Driving a page of a local site (browser flows): asks every time. */
  | 'browser'
  /** Sending load to this machine or a host the user listed (k6): asks every time. */
  | 'load_test'
  /** A tool of a connected MCP server: asks every time. */
  | 'mcp'
  /** An MCP tool the user allowed to run without asking. */
  | 'mcp_trusted';

export type RiskLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';

export type ToolCallStatus = 'completed' | 'error' | 'denied' | 'skipped';

// ------------------------------------------------------------------ approvals (Phase 3)

export type ApprovalStatus =
  'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled' | 'executed' | 'failed' | 'stale';

export interface FileChangePreview {
  path: string;
  change: 'create' | 'modify' | 'delete' | 'move';
  fromPath?: string;
  /** Unified diff (empty for binary files). */
  diff: string;
  added: number;
  removed: number;
}

/** Where a saved action's step runs: in the project on this machine, or on a configured SSH host. */
export type SavedActionTarget = { kind: 'local'; cwd: string } | { kind: 'ssh'; hostId: string };

export interface SavedActionStep {
  title: string;
  target: SavedActionTarget;
  /** Exactly as the user wrote it; run through the shell (/bin/sh locally, the remote shell over SSH). */
  command: string;
  timeoutSeconds: number;
  /** Go on with the next step when this one fails (otherwise the run stops). */
  continueOnError: boolean;
}

/** A named procedure the user defined once (a runbook), e.g. "deploy staging". */
export interface SavedActionDto {
  id: string;
  projectId: string;
  name: string;
  description: string;
  /** The risk the user declared; Friday may rate a run higher from its commands and hosts. */
  risk: Exclude<RiskLevel, 'none'>;
  steps: SavedActionStep[];
  createdAt: string;
  updatedAt: string;
}

export interface SavedActionInput {
  name: string;
  description: string;
  risk: SavedActionDto['risk'];
  steps: SavedActionStep[];
}

export interface RefactorMatch {
  path: string;
  line: number;
  text: string;
  /** Why Friday can't tell it is the same symbol. */
  reason: string;
}

export interface RefactorInfo {
  kind: 'rename' | 'move';
  /** As written, e.g. "cartTotal" or "Cart.total". */
  symbol: string;
  /** "path:line" of the definition. */
  definition: string;
  /** The new name, or the file the symbol moves to. */
  target: string;
  /** Occurrences (rename) or import statements (move) changed. */
  changed: number;
  /** Text matches left unchanged because they may be a different symbol. */
  notChanged: RefactorMatch[];
  /** Uncertain matches the model checked and asked to change too. */
  included: RefactorMatch[];
  notes: string[];
}

export type ApprovalDetails =
  | {
      /** upgrade_dependencies: exact package versions, the commands, and what changes. */
      kind: 'dependency_upgrade';
      ecosystem: 'npm' | 'composer';
      /** Project-relative folder with the manifest and lockfile. */
      folder: string;
      packages: DependencyUpgradeItem[];
      /** The exact commands, run in order in `folder` (no shell). */
      commands: string[][];
      /** Set when the commands run in the project's container. */
      sandbox: { image: string; network: 'none' | 'bridge' } | null;
      /** Manifest and lockfiles that will change (recorded for undo). */
      files: string[];
      riskReasons: string[];
      /** The release-age rule in force (days). */
      minAgeDays: number;
    }
  | {
      /** compose_control: bringing the project's compose services up or down. */
      kind: 'compose';
      action: ComposeAction;
      /** Compose project name (typed to confirm removing volumes). */
      project: string;
      /** Project-relative compose files, the base file first. */
      files: string[];
      /** The exact docker arguments (no shell). */
      argv: string[];
      /** Services the action affects; `dependency` marks ones started only as dependencies. */
      services: Array<{
        name: string;
        image: string;
        build: boolean;
        ports: string[];
        /** Current state, e.g. "running, healthy" or "no container". */
        state: string;
        dependency: boolean;
      }>;
      pull: ComposePull;
      build: boolean;
      removeVolumes: boolean;
      /** Named volumes deleted with removeVolumes (with whether each exists now). */
      volumes: Array<{ name: string; exists: boolean }>;
      anonymousVolumes: number;
      /** Risky settings in the compose file (privileged, Docker socket, host networking). */
      warnings: string[];
      riskReasons: string[];
      /** Seconds Friday waits afterwards for the services to be running and healthy. */
      waitSeconds: number;
    }
  | {
      kind: 'saved_action';
      action: { id: string; name: string; description: string; risk: SavedActionDto['risk'] };
      steps: Array<{
        title: string;
        command: string;
        timeoutSeconds: number;
        continueOnError: boolean;
        riskReasons: string[];
        where:
          | {
              kind: 'local';
              cwd: string;
              sandbox: { image: string; network: 'none' | 'bridge' } | null;
            }
          | {
              kind: 'ssh';
              host: {
                name: string;
                hostname: string;
                port: number;
                username: string;
                environment: HostEnvironment;
              };
            };
      }>;
      /** Production hosts the run touches (their names must be typed to approve). */
      productionHosts: string[];
    }
  | {
      kind: 'file_change';
      changes: FileChangePreview[];
      /** Set when the files are on an SSH host (a project there). */
      remote?: RemoteTargetDto;
      /** Set for rename_symbol and move_symbol: what the multi-file change does. */
      refactor?: RefactorInfo;
    }
  | {
      kind: 'command';
      /** Exact argument vector when no shell is involved. */
      argv: string[] | null;
      /** Exact shell script when shell interpretation is requested. */
      shellCommand: string | null;
      shell: boolean;
      cwd: string;
      /** 'remote' when the command runs on the SSH host of a project there (see `remote`). */
      host: 'local' | 'remote';
      remote?: RemoteTargetDto;
      timeoutSeconds: number;
      /** Names of environment variables passed to the process (values are not shown). */
      env: string[];
      network: boolean;
      riskReasons: string[];
      /** Set when the command runs in the project's container instead of on this machine. */
      sandbox: {
        image: string;
        network: 'none' | 'bridge';
        /** Credential files and folders hidden inside the container. */
        hiddenCredentials: number;
        /** .git is mounted read-only, so nothing in the container can plant git hooks. */
        gitReadOnly: boolean;
        /** Container ports published on 127.0.0.1 (background processes only). */
        ports?: number[];
      } | null;
      /** Set when the command keeps running in the background until stopped (start_process). */
      background?: { name: string } | null;
      /** Set for run_tests: what is tested, and what Friday does around the command. */
      tests?: TestCommandInfo | null;
    }
  | {
      kind: 'document';
      path: string;
      format: 'pdf' | 'docx' | 'xlsx' | 'pptx';
      change: 'create' | 'modify';
      title: string;
      /** What is inside: headings, sheets with their size, or slide titles. */
      outline: string[];
    }
  | {
      kind: 'mcp';
      /** Server name and URL as the user configured them. */
      server: string;
      serverUrl: string;
      tool: string;
      title: string | null;
      description: string;
      /** The exact arguments, pretty-printed JSON. */
      arguments: string;
      readOnly: boolean | null;
      destructive: boolean | null;
      openWorld: boolean | null;
    }
  | {
      kind: 'git';
      operation: 'commit' | 'create_branch';
      /** Set when the repository is on an SSH host (a project there). */
      remote?: RemoteTargetDto;
      /** Current branch (null when HEAD is detached). */
      branch: string | null;
      head: string | null;
      message: string | null;
      newBranch: string | null;
      /** What the commit will contain. */
      files: FileChangePreview[];
      /** True if the repository has hooks that git will run (e.g. pre-commit). */
      hooks: string[];
    }
  | {
      /** Pushing a branch, and optionally opening a pull request for it. */
      kind: 'git_remote';
      operation: 'push' | 'pull_request';
      remote: string;
      /** Where the push goes, with any user name or password removed. */
      remoteUrl: string;
      /** Local branch, pushed to the remote branch of the same name. */
      branch: string;
      head: string;
      /** The remote branch as last fetched; null when it is not on the remote yet. */
      remoteHead: string | null;
      /** False when the remote branch already has every commit (a pull request only). */
      needsPush: boolean;
      /** Commits the remote does not have yet, newest first (at most 50). */
      commits: Array<{ sha: string; subject: string }>;
      commitCount: number;
      /** pre-push hooks git will run. */
      hooks: string[];
      pullRequest: {
        /** OWNER/REPO, or HOST/OWNER/REPO off github.com. */
        repo: string;
        base: string;
        title: string;
        /** The exact description, including the verification section Friday adds. */
        body: string;
        draft: boolean;
      } | null;
    }
  | {
      kind: 'remote';
      host: {
        name: string;
        hostname: string;
        port: number;
        username: string;
        environment: HostEnvironment;
      };
      /** Exact command string executed by the remote user's shell. */
      command: string;
      /** For predefined diagnostics, the check name; null for free-form commands. */
      check: string | null;
      expectedImpact: string;
      downtime: string;
      rollback: string;
      verification: string;
      riskReasons: string[];
      timeoutSeconds: number;
    }
  | {
      kind: 'task_permissions';
      /** The task, step by step, as the agent describes it. */
      plan: string[];
      /** Project files that may be created or modified; entries ending in "/" cover a folder. */
      files: string[];
      /** Exact commands (argv, no shell) that may run in the project root. */
      commands: string[][];
      /** Local sites (origins such as http://localhost:5173) browser flows may run on. */
      sites?: string[];
      maxActions: number;
      minutes: number;
    }
  | {
      /** run_load_test: the k6 script Friday generated, and where and how hard it hits. */
      kind: 'load_test';
      target: LoadTestTargetInfo;
      /** Constant load, or ramp stages (then vus is the highest stage). */
      vus: number;
      stages: Array<{ durationSeconds: number; targetVus: number }> | null;
      durationSeconds: number;
      thinkTimeMs: number;
      /** Each virtual user runs these in order, again and again. */
      requests: Array<{
        name: string;
        method: string;
        url: string;
        body: string | null;
        expectStatus: number | null;
      }>;
      /** As k6 writes them, e.g. "p(95) < 500 ms". */
      thresholds: string[];
      /** The exact script k6 runs. */
      script: string;
      /** The k6 program and version on this machine. */
      k6: string;
      /** The most this target allows (Settings for listed hosts). */
      limits: { maxVus: number; maxDurationSeconds: number };
      riskReasons: string[];
    }
  | {
      /** query_database: one read-only statement against a connection the user added. */
      kind: 'database_query';
      connection: {
        name: string;
        engine: DbEngine;
        environment: HostEnvironment;
        /** user@host:port/database, or the SQLite file. */
        target: string;
      };
      /** The exact statement. */
      sql: string;
      maxRows: number;
      timeoutSeconds: number;
      /** Where the password comes from, e.g. "DB_PASSWORD in the project's .env"; null for SQLite. */
      credential: string | null;
      /** How read-only is enforced, as shown to the user. */
      safeguards: string[];
      /** The planner's row estimate, when the database gives one. */
      estimatedRows: number | null;
      riskReasons: string[];
    }
  | {
      /** run_browser_flow: the steps Friday will take on a page of a local site. */
      kind: 'browser_flow';
      title: string;
      startUrl: string;
      /** e.g. http://localhost:5173 (what a task permission for flows covers). */
      origin: string;
      width: number;
      height: number;
      /** Each step as it will run, in order; typed values appear in full. */
      steps: BrowserFlowStepPreview[];
      /** The browser that runs it. */
      engine: string;
      riskReasons: string[];
    };

export interface LoadTestTargetInfo {
  /** The listed target's name; null for this machine. */
  name: string | null;
  /** Origin the requests go to, e.g. http://localhost:5173. */
  origin: string;
  environment: HostEnvironment | 'local';
}

/** Web access: searching (Tavily) and reading public pages, and deep research built on them. */
export interface WebSettings {
  /** The user's switch: when off, no web tool is offered to the model. */
  enabled: boolean;
  /** Per deep research. */
  maxSearches: number;
  maxPages: number;
  maxMinutes: number;
}

export interface WebStatusDto {
  settings: WebSettings;
  /** TAVILY_API_KEY is set (its value never leaves the server). */
  searchConfigured: boolean;
  /** The file to add TAVILY_API_KEY to. */
  envFile: string;
  /** The most the limits can be set to. */
  hardLimits: { maxSearches: number; maxPages: number; maxMinutes: number };
}

export interface ResearchSource {
  /** Citation number in the report ([1], [2], …); only sources that were read have one. */
  n: number | null;
  url: string;
  title: string;
  site: string;
  publishedAt: string | null;
  status: 'pending' | 'read' | 'failed';
  error: string | null;
}

export interface ResearchDto {
  id: string;
  sessionId: string;
  runId: string;
  toolCallId: string;
  projectId: string | null;
  question: string;
  status: 'running' | 'completed' | 'stopped' | 'failed';
  phase: 'planning' | 'searching' | 'reading' | 'writing' | 'done';
  subQuestions: string[];
  searches: Array<{ query: string; results: number; error: string | null }>;
  sources: ResearchSource[];
  /** Markdown with citations linked to their sources; null until written. */
  report: string | null;
  /** Why it stopped early or failed, or which limit cut it short. */
  note: string | null;
  limits: { maxSearches: number; maxPages: number; maxMinutes: number };
  startedAt: string;
  finishedAt: string | null;
}

/** Voice: Kokoro speaks replies, Whisper transcribes the microphone, both on this machine. */
export type VoiceModelId = 'speech' | 'transcription';

export interface VoiceModelDto {
  id: VoiceModelId;
  /** e.g. "Kokoro 82M (8-bit)". */
  label: string;
  /** "onnx-community/Kokoro-82M-v1.0-ONNX" */
  repo: string;
  /** The pinned Hugging Face revision (commit). */
  revision: string;
  /** The model's page at that revision. */
  url: string;
  license: string;
  sizeBytes: number;
  state: 'missing' | 'downloading' | 'ready' | 'error';
  receivedBytes: number;
  error: string | null;
}

export interface VoiceOption {
  id: string;
  name: string;
  accent: 'American' | 'British';
  gender: 'female' | 'male';
}

export interface VoiceSettings {
  voice: string;
  /** 0.7–1.4 */
  speed: number;
  /** What the microphone hears: English, or detected per recording. */
  language: 'english' | 'auto';
}

export interface VoiceStatusDto {
  /** False when the speech packages are missing from this build. */
  installed: boolean;
  models: VoiceModelDto[];
  voices: VoiceOption[];
  settings: VoiceSettings;
}

/** The spoken version of a run's reply: prose, with code and output described instead of read. */
export interface SpokenReplyDto {
  runId: string;
  text: string;
  /** The text split for synthesis, in order (sentences, a few hundred characters at most). */
  chunks: string[];
  model: string;
}

/** A host the user allows load tests against (Settings), with its own limits. */
export interface LoadTargetDto {
  id: string;
  name: string;
  /** http(s) origin, e.g. https://staging.example.com. */
  origin: string;
  environment: HostEnvironment;
  maxVus: number;
  maxDurationSeconds: number;
  createdAt: string;
}

export type LoadTargetInput = Omit<LoadTargetDto, 'id' | 'createdAt'>;

export interface LatencySummary {
  avg: number;
  med: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
}

/** A finished k6 run (the Load test card). */
export interface LoadTestDto {
  id: string;
  sessionId: string;
  runId: string;
  toolCallId: string;
  projectId: string | null;
  target: LoadTestTargetInfo;
  status: 'passed' | 'failed' | 'error';
  /** Why it could not run or stopped early. */
  error: string | null;
  durationMs: number;
  vusMax: number;
  requests: number;
  /** Requests per second. */
  rate: number;
  /** Share of requests that failed (0–1). */
  failedRate: number;
  /** Milliseconds. */
  latency: LatencySummary | null;
  perRequest: Array<{
    name: string;
    count: number;
    failedRate: number;
    p95: number | null;
    avg: number | null;
    /** The status codes it got, most frequent first (0: no response, e.g. refused). */
    statuses: Array<{ status: number; count: number }>;
    /** The start of the first unexpected answer, per status. */
    errorSamples: Array<{ status: number; body: string }>;
  }>;
  thresholds: Array<{ metric: string; condition: string; ok: boolean; actual: string | null }>;
  checks: Array<{ name: string; passes: number; fails: number }>;
  createdAt: string;
}

export interface BrowserFlowStepPreview {
  action: 'goto' | 'click' | 'fill' | 'select' | 'check' | 'uncheck' | 'press' | 'wait' | 'expect';
  description: string;
}

export interface BrowserFlowStepDto {
  /** 0 is opening the start page; 1 and on are the flow's steps. */
  index: number;
  label: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  url: string | null;
  title: string | null;
  /** Console errors, uncaught exceptions and failed requests during the step. */
  problems: string[];
  /** Dialogs answered, navigations blocked. */
  notes: string[];
  error: string | null;
  /** Screenshot after the step. */
  attachmentId: string | null;
}

export interface BrowserFlowDto {
  id: string;
  sessionId: string;
  runId: string;
  toolCallId: string;
  projectId: string | null;
  title: string;
  startUrl: string;
  width: number;
  height: number;
  engine: string;
  status: 'passed' | 'failed' | 'cancelled';
  durationMs: number;
  steps: BrowserFlowStepDto[];
  createdAt: string;
}

export interface DependencyAdvisory {
  title: string;
  severity: string;
  url: string | null;
}

export interface DependencyUpgradeItem {
  name: string;
  /** npm workspace folder, relative to the npm root (null: the root package). */
  workspace: string | null;
  dev: boolean;
  from: string;
  to: string;
  specBefore: string;
  specAfter: string;
  change: 'major' | 'minor' | 'patch' | 'downgrade';
  releasedAt: string | null;
  ageDays: number | null;
  /** Younger than the release-age rule (or of unknown age), allowed explicitly. */
  recent: boolean;
  /** Advisories the new version is no longer affected by. */
  fixes: DependencyAdvisory[];
  /** Advisories that still apply to the new version. */
  remaining: DependencyAdvisory[];
  /** Lines from the release notes in between that announce breaking changes. */
  breaking: string[];
  /** GitHub repository the notes came from ("owner/name"). */
  repo: string | null;
  /** Why notes are missing, when they are. */
  notesError: string | null;
}

export type ComposeAction = 'up' | 'start' | 'stop' | 'restart' | 'down';
export type ComposePull = 'never' | 'missing' | 'always';

export type HostEnvironment = 'development' | 'staging' | 'production';

// ------------------------------------------------------------------ databases (read-only)

export type DbEngine = 'postgres' | 'mysql' | 'sqlite';
export type DbSslMode = 'disable' | 'require' | 'verify';

/**
 * A database connection the user added. Friday stores where to connect and the NAME of the
 * variable holding the password (or the whole connection URL), never its value.
 */
export interface DbConnectionDto {
  id: string;
  name: string;
  engine: DbEngine;
  /** Only this project's conversations may use it; null: any conversation. */
  projectId: string | null;
  environment: HostEnvironment;
  /** postgres/mysql with separate fields (null when the URL variable holds them). */
  host: string | null;
  port: number | null;
  database: string | null;
  username: string | null;
  /** postgres/mysql: a variable holding the password, or the whole connection URL. */
  secretVar: string | null;
  secretKind: 'password' | 'url';
  ssl: DbSslMode;
  /** sqlite: the database file (absolute, or relative to the project). */
  path: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DbConnectionInput = Omit<DbConnectionDto, 'id' | 'createdAt' | 'updatedAt'>;

export interface DbConnectionTestResult {
  ok: boolean;
  message: string;
  /** Advice, e.g. the database user can also write. */
  warnings: string[];
}

export interface SshHostDto {
  id: string;
  name: string;
  hostname: string;
  port: number;
  username: string;
  /** Path to a private key file (its contents are never read by Friday), or null to use ssh-agent. */
  identityFile: string | null;
  environment: HostEnvironment;
  /** SHA256 fingerprints trusted for this host. Empty means untrusted: connections are refused. */
  trustedFingerprints: string[];
  createdAt: string;
}

export interface LogSourceDto {
  id: string;
  label: string;
  path: string;
  createdAt: string;
}

// ------------------------------------------------------------------ memory (Phase 6)

export type MemoryScope = 'user' | 'project' | 'session' | 'operational';

export type MemoryCategory =
  | 'preference'
  | 'architecture'
  | 'stack'
  | 'command'
  | 'environment'
  | 'deployment'
  | 'known_issue'
  | 'decision'
  | 'objective'
  | 'progress'
  | 'discovery'
  | 'rejected_approach'
  | 'blocker'
  | 'procedure'
  | 'lesson';

/** pending: proposed by the agent, waiting for the user (user-scope memories only). */
export type MemoryStatus = 'active' | 'pending' | 'superseded' | 'rejected';

export interface MemoryDto {
  id: string;
  scope: MemoryScope;
  category: MemoryCategory;
  content: string;
  projectId: string | null;
  sessionId: string | null;
  status: MemoryStatus;
  /** confirmed: verified by a tool result or stated by the user; assumed: inferred. */
  confidence: 'confirmed' | 'assumed';
  pinned: boolean;
  source: 'agent' | 'user';
  sourceRunId: string | null;
  supersedesId: string | null;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
  useCount: number;
}

export interface MemorySettingsDto {
  enabled: boolean;
  disabledProjectIds: string[];
}

/** A memory as it was shown to the model for one run. */
export interface MemoryRef {
  id: string;
  scope: MemoryScope;
  category: MemoryCategory;
  content: string;
  /** Why it was included: pinned, an approved user preference, session context, or relevance. */
  reason: 'pinned' | 'preference' | 'session' | 'relevant';
}

export interface DeploymentStep {
  title: string;
  /** Exact command, if the step is a command. */
  command: string | null;
  /** "local", or the name of a configured SSH host. */
  where: string;
  risk: RiskLevel;
  causesDowntime: boolean;
  reversible: boolean;
  rollback: string | null;
}

export interface DeploymentPlanDto {
  id: string;
  sessionId: string;
  runId: string;
  toolCallId: string;
  title: string;
  environment: HostEnvironment;
  target: string;
  summary: string;
  preChecks: string[];
  steps: DeploymentStep[];
  verification: string[];
  rollbackPlan: string;
  dataLossRisk: string;
  downtimeEstimate: string;
  createdAt: string;
}

export interface ApprovalDto {
  id: string;
  sessionId: string;
  runId: string;
  projectId: string | null;
  toolCallId: string;
  toolName: string;
  category: PermissionCategory;
  risk: RiskLevel;
  title: string;
  /** What will happen, in one or two sentences. */
  summary: string;
  /** Why the agent says the action is needed. Model-written: treat as a claim, not a fact. */
  reason: string;
  details: ApprovalDetails;
  /** The client must echo this when approving, proving which exact action was reviewed. */
  actionHash: string;
  status: ApprovalStatus;
  decisionNote: string | null;
  resultSummary: string | null;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  /**
   * When set, approving requires typing this exact text (e.g. the production host name).
   * Enforced by the server, not just the UI.
   */
  confirmationRequired: string | null;
  /**
   * Set when this action was approved automatically because it fell within a task permission
   * the user approved: the id of that task-permission approval.
   */
  grantedBy: string | null;
}

/**
 * App-wide notices streamed from GET /api/events, for every conversation: only what is needed to
 * notify the user (titles are the same text the approval card shows).
 */
export type AppNotice =
  | {
      type: 'approval_requested';
      sessionId: string;
      runId: string;
      approvalId: string;
      title: string;
      risk: RiskLevel;
    }
  | {
      type: 'question_asked';
      sessionId: string;
      runId: string;
      questionId: string;
      /** The first question's text. */
      title: string;
    }
  | {
      type: 'run_finished';
      sessionId: string;
      runId: string;
      status: RunStatus;
      durationMs: number | null;
    }
  | { type: 'process_updated'; process: ProcessDto }
  /** A health monitor was checked; `transition` is set when it went down or recovered. */
  | { type: 'monitor_updated'; monitor: MonitorDto; transition: 'down' | 'up' | null }
  | { type: 'mcp_updated'; serverId: string };

/** How Friday may use one tool of a connected MCP server. */
export type McpToolPolicy = 'ask' | 'allow' | 'off';

export interface McpToolDto {
  name: string;
  title: string | null;
  description: string;
  /** The server's own hints (not guarantees). */
  readOnly: boolean | null;
  destructive: boolean | null;
  policy: McpToolPolicy;
}

/** A remote MCP server (an app) the user connected in Settings. */
export interface McpServerDto {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  /** connected: tools usable; needs_auth: sign in first; error: see `error`. */
  status: 'connected' | 'needs_auth' | 'error' | 'disconnected';
  error: string | null;
  /** Signed in with OAuth (tokens stored on this machine). */
  signedIn: boolean;
  /** A static access token was configured instead of OAuth. */
  hasToken: boolean;
  tools: McpToolDto[];
  toolsRefreshedAt: string | null;
  createdAt: string;
}

/** Code map index of a project (Project settings). */
export interface CodeMapStatusDto {
  files: number;
  symbols: number;
  /** Last refresh in this server run (null until the code map is first used after a start). */
  lastRefresh: { at: string; durationMs: number; truncated: boolean } | null;
}

/** A background process (dev server, watcher) Friday started with the user's approval. */
export interface ProcessDto {
  /** Short id the model and the API use, e.g. "proc_1a2b3c4d". */
  id: string;
  projectId: string;
  /** Conversation that started it. */
  sessionId: string;
  name: string;
  /** The command as shown on the approval card. */
  command: string;
  cwd: string;
  sandbox: { image: string; network: 'none' | 'bridge'; ports: number[] } | null;
  status: 'running' | 'stopping' | 'stopped' | 'exited';
  exitCode: number | null;
  signal: string | null;
  /** Why it could not start (e.g. command not found). */
  error: string | null;
  /** Who stopped it; null when it exited by itself. */
  stoppedBy: 'user' | 'friday' | 'shutdown' | null;
  /** Local URLs seen in its output (e.g. a dev server's address). */
  urls: string[];
  startedAt: string;
  endedAt: string | null;
}

export interface ProcessOutputDto {
  process: ProcessDto;
  output: string;
  /** Pass back as `since` to get only newer output. */
  cursor: number;
  /** True when older output was discarded (only the most recent output is kept). */
  dropped: boolean;
}

/** State of the task permission active in a run (see request_task_permissions). */
export interface TaskPermissionDto {
  /** The approval in which the user granted it. */
  approvalId: string;
  runId: string;
  files: string[];
  commands: string[][];
  /** Local sites browser flows may run on. */
  sites: string[];
  maxActions: number;
  used: number;
  expiresAt: string;
  active: boolean;
  /** Why it is no longer active. */
  ended: 'revoked' | 'expired' | 'used_up' | 'replaced' | null;
}

export interface FileChangeDto {
  id: number;
  approvalId: string | null;
  sessionId: string | null;
  path: string;
  fromPath: string | null;
  change: 'create' | 'modify' | 'delete' | 'move';
  createdAt: string;
  revertedAt: string | null;
}

export interface PlanStep {
  title: string;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
}

/** Execution metadata for a tool result message. */
export interface ToolExecutionDto {
  callId: string;
  name: string;
  /** Model-supplied arguments (JSON text, truncated for display). */
  arguments: string;
  status: ToolCallStatus;
  summary: string;
  durationMs: number;
  truncated: boolean;
  approvalId: string | null;
}

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';
export type MessageStatus = 'complete' | 'partial' | 'cancelled' | 'error';

export interface MessageDto {
  id: number;
  sessionId: string;
  runId: string | null;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  model: string | null;
  createdAt: string;
  /** Assistant messages: tool calls the model requested. */
  toolCalls?: Array<{ id: string; name: string; arguments: string }>;
  /** Tool messages: the call this result answers, plus execution metadata. */
  toolCallId?: string;
  tool?: ToolExecutionDto;
  /** Images attached to a user message, or returned by view_image. */
  attachments?: AttachmentDto[];
}

/** An image the user attached (or view_image loaded). The bytes are at /api/attachments/:id. */
export interface AttachmentDto {
  id: string;
  name: string | null;
  mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  size: number;
  width: number;
  height: number;
  createdAt: string;
}

export type RunStatus =
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted'
  | 'blocked';

/** Why a run stopped without completing. Provider errors plus agent-loop safeguards. */
export type RunErrorKind =
  | ProviderErrorKind
  | 'limit_reached'
  | 'repeated_failures'
  | 'context_overflow'
  | 'approval_expired';

export interface RunCheckpoint {
  iteration: number;
  toolCalls: number;
  filesChanged: string[];
  lastCommand: { title: string; result: string } | null;
  plan: PlanStep[] | null;
  updatedAt: string;
}

export type VerificationStatus = 'verified' | 'failed' | 'unverified' | 'no_changes';

export interface RunReport {
  status: VerificationStatus;
  /** One-sentence explanation of the status, generated from records (not by the model). */
  note: string;
  files: Array<{
    path: string;
    change: 'create' | 'modify' | 'delete' | 'move';
    fromPath: string | null;
    reverted: boolean;
    /** The file no longer matches what Friday wrote (edited elsewhere afterwards). */
    modifiedSince: boolean;
  }>;
  commands: Array<{
    title: string;
    result: string;
    exitCode: number | null;
    /** Looks like a test, build, lint or type-check command. */
    verification: boolean;
    /** Ran after the last file change in this run. */
    afterLastChange: boolean;
  }>;
  commits: string[];
  /** Screenshots compared before and after a change (absent in reports saved before this). */
  visuals?: VisualComparison[];
}

/** A page captured before and after a change, with the difference highlighted. */
export interface VisualComparison {
  url: string;
  width: number;
  height: number;
  fullPage: boolean;
  before: AttachmentDto;
  after: AttachmentDto;
  /** Null when nothing visible changed. */
  diff: AttachmentDto | null;
  /** Share of pixels that changed, 0–1. */
  changedRatio: number;
  /** Number of separate changed areas. */
  regions: number;
  createdAt: string;
}

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'nit';

/** What a code review looked at. */
export interface ReviewTarget {
  kind: 'uncommitted' | 'branch' | 'pull_request' | 'other';
  /** e.g. "uncommitted changes", "feature-x against main", "pull request #12". */
  label: string;
  base: string | null;
  head: string | null;
  /** The pull request's page, for pull requests. */
  url: string | null;
}

export interface ReviewFinding {
  /** 1-based, in the order shown (most severe first). */
  n: number;
  severity: FindingSeverity;
  title: string;
  file: string;
  line: number | null;
  /** Model-written: why this is a problem, with the concrete failure. */
  reason: string;
  /** An exact edit: replace old_text (copied from the file) with new_text. */
  suggestion: { oldText: string; newText: string; applies: boolean | null } | null;
  /** A described fix, when there is no exact edit. */
  fix: string | null;
  /**
   * Checked by Friday: the line is inside the reviewed change, elsewhere in the file, or the file
   * or line does not exist ("unchecked" when it could not be checked).
   */
  location: 'in_change' | 'outside_change' | 'not_found' | 'unchecked';
  status: 'open' | 'fix_requested' | 'dismissed';
}

export type TestFramework = 'vitest' | 'jest' | 'node' | 'pytest' | 'go' | 'playwright';

/** What a run_tests approval covers beyond the command itself. */
export interface TestCommandInfo {
  framework: TestFramework;
  /** The suite's folder, relative to the project root. */
  suite: string;
  scope: 'changed' | 'files' | 'all';
  /** Changed files the related tests are chosen for (scope "changed"). */
  changedFiles: string[];
  /** Test files run (when Friday chose or was given them). */
  testFiles: string[];
  nameFilter: string | null;
  coverage: boolean;
  /** Failed tests are run once more, the same way, to tell flaky tests from real failures. */
  retryFailures: boolean;
  /** Playwright: the command its config starts first (webServer), if any. */
  webServer?: string | null;
}

export interface TestLocation {
  file: string;
  line: number | null;
}

export interface TestFailure {
  /** File and full name, e.g. "src/cart.test.ts › total › adds tax". */
  name: string;
  file: string | null;
  /** First lines of the error, without the stack. */
  message: string;
  /** First project location in the error's stack (often the code under test). */
  at: TestLocation | null;
  /** Failed in an earlier run too (the same test, any code). */
  failedBefore: number;
  /** Playwright: what it saved when the test failed. */
  artifacts?: TestArtifacts | null;
}

export interface TestArtifacts {
  /** The screenshot, stored with the conversation. */
  screenshotId: string | null;
  /** Project-relative trace (open with `npx playwright show-trace <path>`). */
  trace: string | null;
  /** Project-relative video, when the config records one. */
  video: string | null;
}

export interface TestTiming {
  name: string;
  file: string | null;
  durationMs: number;
  /** Median of this test's earlier passing runs. */
  usualMs: number | null;
}

export interface FlakyTest {
  name: string;
  file: string | null;
  /** Why it is considered flaky. */
  evidence: 'passed_on_retry' | 'mixed_on_same_code';
  detail: string;
}

export interface ChangedLineCoverage {
  file: string;
  /** Executable changed lines, and how many of them ran. */
  lines: number;
  covered: number;
  /** Changed lines that never ran, as ranges. */
  uncovered: Array<[number, number]>;
  /** The file was not loaded by the tests at all. */
  notLoaded: boolean;
}

export interface TestRunDto {
  id: string;
  sessionId: string | null;
  runId: string;
  toolCallId: string;
  projectId: string;
  suite: string;
  framework: TestFramework;
  scope: TestCommandInfo['scope'];
  command: string;
  status: 'passed' | 'failed' | 'error';
  exitCode: number | null;
  durationMs: number;
  counts: { passed: number; failed: number; skipped: number; flaky: number };
  /** Set when the command failed before any test ran (e.g. a syntax error or bad config). */
  error: string | null;
  failures: TestFailure[];
  flaky: FlakyTest[];
  slowest: TestTiming[];
  /** Null when coverage was not requested; `available: false` when it could not be measured. */
  coverage: { available: boolean; note: string | null; files: ChangedLineCoverage[] } | null;
  createdAt: string;
}

export interface ReviewDto {
  id: string;
  sessionId: string;
  runId: string;
  toolCallId: string;
  target: ReviewTarget;
  summary: string;
  findings: ReviewFinding[];
  createdAt: string;
}

/**
 * How Friday works in a conversation. ask and plan only read (enforced by the tool policy); code
 * and debug change things with approvals; auto lets Friday choose, as before modes existed.
 */
export type AgentMode = 'auto' | 'code' | 'plan' | 'debug' | 'ask';

/** A suggested follow-up shown as a chip after a run. */
export interface NextStep {
  label: string;
  /**
   * For action "prompt": the exact message sent when the chip is clicked. For "switch_mode": sent
   * after switching, when not empty.
   */
  prompt: string;
  action: 'prompt' | 'open_memory' | 'switch_mode';
  /** For action "switch_mode": the mode to switch the conversation to. */
  mode?: AgentMode;
  /** records: derived by Friday from what actually happened; model: proposed by the model. */
  source: 'records' | 'model';
}

export interface RunDto {
  id: string;
  sessionId: string;
  status: RunStatus;
  model: string | null;
  /** The conversation's mode when the run started; null for runs from before modes. */
  mode: AgentMode | null;
  errorKind: RunErrorKind | null;
  errorMessage: string | null;
  retryable: boolean;
  startedAt: string;
  finishedAt: string | null;
  checkpoint: RunCheckpoint | null;
  report: RunReport | null;
  suggestions: NextStep[] | null;
}

export interface SessionSummaryDto {
  id: string;
  projectId: string | null;
  title: string;
  createdAt: string;
  updatedAt: string;
  lastRunStatus: RunStatus | null;
  mode: AgentMode;
}

/** A conversation matching a sidebar search, by its title, its messages, or both. */
export interface SessionSearchResultDto {
  session: SessionSummaryDto;
  titleMatch: boolean;
  /** Text around the latest message match, or null when only the title matched. */
  snippet: string | null;
}

export interface SessionDetailDto extends SessionSummaryDto {
  messages: MessageDto[];
  latestRun: RunDto | null;
  hasSummary: boolean;
  plan: PlanStep[] | null;
  approvals: ApprovalDto[];
  /** Every run in the session, oldest first (for per-run reports). */
  runs: RunDto[];
  deploymentPlans: DeploymentPlanDto[];
  reviews: ReviewDto[];
  testRuns: TestRunDto[];
  browserFlows: BrowserFlowDto[];
  loadTests: LoadTestDto[];
  research: ResearchDto[];
  /** Questions the agent asked (ask_user), answered or still waiting. */
  questions: QuestionDto[];
  /** Memories shown to the model, per run id. */
  memoryUsage: Record<string, MemoryRef[]>;
}

export type RunPhase =
  | 'preparing'
  | 'compacting'
  | 'waiting_for_model'
  | 'streaming'
  | 'running_tool'
  | 'reading_results'
  | 'awaiting_approval'
  | 'awaiting_answer';

// ------------------------------------------------------------------ questions and prompt enhancement

/** One choice offered for a question. */
export interface QuestionOption {
  label: string;
  description: string | null;
}

/** A clarifying question with choices; the user can always answer in their own words too. */
export interface QuestionItem {
  question: string;
  /** A short tag shown above the question ("Scope", "Database"). */
  header: string | null;
  options: QuestionOption[];
  multiSelect: boolean;
}

/** The user's answer to one question: chosen option labels and/or their own words. */
export interface QuestionAnswer {
  selected: string[];
  text: string | null;
}

export type QuestionStatus = 'pending' | 'answered' | 'skipped' | 'expired' | 'cancelled';

/** Questions the agent asked during a run (ask_user); the run waits for the answer. */
export interface QuestionDto {
  id: string;
  sessionId: string;
  runId: string;
  toolCallId: string;
  questions: QuestionItem[];
  /** One per question when answered; null otherwise. */
  answers: QuestionAnswer[] | null;
  status: QuestionStatus;
  createdAt: string;
  expiresAt: string;
  answeredAt: string | null;
}

/** The user's reply to a question card. `skip` lets Friday decide (it states its assumptions). */
export type QuestionReply = { answers: QuestionAnswer[] } | { skip: true };

/** POST /api/questions/:id/answer. */
export type AnswerQuestionRequest = QuestionReply & { sessionId: string };

/** POST /api/enhance: improve a draft before it is sent. */
export interface EnhancePromptRequest {
  draft: string;
  projectId: string | null;
  sessionId: string | null;
  /** Answers to the questions of the previous step; when present Friday writes the prompt. */
  answers?: Array<{ question: string; answer: string }>;
  /** Write the prompt without asking (the user skipped the questions). */
  noQuestions?: boolean;
  /**
   * The mode the message will be sent in. A conversation's own mode wins; this covers a new
   * conversation, whose mode is only picked in the composer so far.
   */
  mode?: AgentMode;
}

/** The best way to proceed with an improved prompt, judged from the draft and its context. */
export interface PromptRecommendation {
  /** Short action, e.g. "Plan first" (at most 40 characters). */
  label: string;
  /** One sentence on why, based on the draft, the conversation, the plan or the last run. */
  reason: string;
  /** A mode that suits the request better than the current one; null to keep the mode. */
  mode: Exclude<AgentMode, 'auto'> | null;
}

export type EnhancePromptResult =
  | { kind: 'questions'; questions: QuestionItem[] }
  | { kind: 'prompt'; prompt: string; recommendation: PromptRecommendation | null };

/** Server-Sent Event payloads for a run. `seq` is also sent as the SSE `id`. */
export type RunEvent =
  | { seq: number; type: 'run_started'; runId: string; sessionId: string; model: string }
  | { seq: number; type: 'phase'; phase: RunPhase; detail?: string }
  | { seq: number; type: 'text_delta'; delta: string }
  | { seq: number; type: 'tool_started'; callId: string; name: string; arguments: string }
  | {
      seq: number;
      type: 'tool_finished';
      callId: string;
      name: string;
      status: ToolCallStatus;
      summary: string;
      durationMs: number;
      /** Images the tool produced (screenshot, view_image), shown right away. */
      attachments?: AttachmentDto[];
    }
  | { seq: number; type: 'plan_updated'; plan: PlanStep[] }
  | { seq: number; type: 'approval_requested'; approval: ApprovalDto }
  | { seq: number; type: 'approval_resolved'; approval: ApprovalDto }
  | { seq: number; type: 'task_permission'; permission: TaskPermissionDto }
  | { seq: number; type: 'command_output'; callId: string; chunk: string }
  | { seq: number; type: 'deployment_plan'; plan: DeploymentPlanDto }
  | { seq: number; type: 'review'; review: ReviewDto }
  | { seq: number; type: 'test_run'; testRun: TestRunDto }
  | { seq: number; type: 'browser_flow'; flow: BrowserFlowDto }
  | { seq: number; type: 'load_test'; loadTest: LoadTestDto }
  | { seq: number; type: 'research'; research: ResearchDto }
  | { seq: number; type: 'question'; question: QuestionDto }
  | { seq: number; type: 'memories_used'; memories: MemoryRef[] }
  | { seq: number; type: 'memory_saved'; memory: MemoryDto }
  | { seq: number; type: 'message_saved'; message: MessageDto }
  | {
      seq: number;
      type: 'run_finished';
      run: RunDto;
    };

// ------------------------------------------------------------------ health monitors

/** What a health monitor checks. Defined only by the user (Monitors panel). */
export type MonitorTarget =
  | {
      kind: 'http';
      url: string;
      /** Exact status expected; null means any 2xx or 3xx. */
      expectedStatus: number | null;
      /** Text the response body must contain (the body is never stored). */
      contains: string | null;
      timeoutSeconds: number;
    }
  | {
      kind: 'ssh';
      hostId: string;
      /** A systemd unit that must be active. */
      service: string | null;
      /** Disk usage of this path must stay at or under diskMaxPercent. */
      diskPath: string | null;
      diskMaxPercent: number | null;
    }
  /** A background process of the project (start_process) with this name is running. */
  | { kind: 'process'; processName: string }
  /** A service of the project's compose file is running (and healthy if it has a check). */
  | { kind: 'compose'; service: string; file: string | null };

export type MonitorKind = MonitorTarget['kind'];

export interface MonitorInput {
  name: string;
  /** Required for process and compose monitors; optional context for the others. */
  projectId: string | null;
  target: MonitorTarget;
  intervalMinutes: number;
  /** Consecutive failed checks before the monitor counts as down (and notifies). */
  failuresBeforeAlert: number;
  enabled: boolean;
}

export type MonitorStatus = 'pending' | 'up' | 'down' | 'paused';

export interface MonitorCheckDto {
  at: string;
  ok: boolean;
  durationMs: number | null;
  message: string;
}

export interface MonitorDto extends MonitorInput {
  id: string;
  status: MonitorStatus;
  /** When the current up/down status began. */
  statusSince: string | null;
  lastCheckedAt: string | null;
  lastMessage: string | null;
  consecutiveFailures: number;
  /** The latest checks, oldest first (at most 30). */
  recent: MonitorCheckDto[];
  createdAt: string;
  updatedAt: string;
}

export interface MonitorEventDto {
  at: string;
  status: 'up' | 'down';
  message: string;
}

export interface MonitorDetailDto {
  monitor: MonitorDto;
  /** Newest first. */
  checks: MonitorCheckDto[];
  /** Status changes, newest first. */
  events: MonitorEventDto[];
}

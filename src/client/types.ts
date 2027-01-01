// ---------------------------------------------------------------------------
// The report, as this half reads it
// ---------------------------------------------------------------------------
import type {
  CommitDiff,
  FileHistory,
  FileHistoryCommit,
} from 'dsh-gitnexus-wire';
//
// Declared locally rather than imported from `../gitnexus/coverage.js`. The two
// halves ship as separate artifacts — this one is compiled to CommonJS and wrapped
// into a `window.__ModuleLoader__` factory whose `require` only resolves platform
// modules — so a relative import of a host module would not resolve at runtime and
// would break the single-module constraint the loader requires.
//
// Every field is optional and read defensively, because that is how the panel
// already behaves: it renders against a partial report, a report from an older
// index that never recorded a field, and a failed fetch. Making these required
// would delete the guards rather than check them.

/** One entry of the report's warnings list. */
export interface ClientWarning {
  level: string;
  code: string;
  message: string;
}

/**
 * The file/coverage counts the header summarises.
 *
 * Every field is required: the host builds this block unconditionally for a report
 * that has an index. Only the outer member is optional, because the panel also
 * renders a partial `{ repo: { indexed: false } }` for a project that has none.
 */
export interface ClientTotals {
  scanned: number;
  selected: number;
  indexedInGraph: number;
  large: number;
  largeBytes: number;
  suppressedDeclarations: number;
  /** Present on a scan-only report; older hosts may omit it. */
  scannedBytes?: number;
}

/** The effective size cap and where it came from. Built unconditionally too. */
export interface ClientCap {
  text: string;
  source: string;
  maxText: string;
}

/** What the graph holds. */
export interface ClientGraph {
  nodes: number;
  edges: number;
  communities: number;
  processes: number;
  embeddings: number;
  edgesPerNode: number;
  /** Absent on hosts that predate process-budget reporting. */
  processDetection?: {
    maxProcesses?: number | null;
    maxProcessBranching?: number | null;
    maxProcessTraceDepth?: number | null;
    maxEntryPointCandidates?: number | null;
  } | null;
  /** The verdict + sentence for how complete the flow count is. */
  processCoverage?: { state?: string; note?: string } | null;
}

/** One query surface's availability. */
export interface ClientCapability {
  status?: string;
  skipReason?: string;
  provider?: string;
  /** Chunk ceiling the provider reports for exact (non-indexed) vector scans. */
  exactScanLimit?: number;
}

/** Freshness of the index against HEAD. */
export interface ClientStaleness {
  state?: string;
  indexedCommit?: string | null;
  headCommit?: string | null;
  branch?: string | null;
  /** Null when git could not be asked — not the same as a clean tree. */
  dirtyCount?: number | null;
  aheadBehind?: { behind?: number; ahead?: number } | null;
  gitAvailable?: boolean;
  /** Why git could not be read, when `gitAvailable` is false. */
  reason?: string | null;
}

/** Resolver confidence: untyped receiver sites, by member name. */
export interface ClientGraphQuality {
  totalSites?: number;
  counts?: Record<string, unknown>;
}

/** Analysis configuration that forces a rebuild when it changes. */
export interface ClientProvenance {
  schemaFingerprint?: string | null;
  contentRetention?: string | null;
  ftsProfile?: string | null;
  crossLanguageProperties?: number;
  runnerCliVersion?: string | null;
}

/** Whether the installed GitNexus CLI matches the one that wrote the index. */
export interface ClientCompatibility {
  indexedBy?: string | null;
  installed?: string | null;
  status?: 'match' | 'mismatch' | 'unknown' | string;
  message?: string;
  /** The peer range both sides are judged against. */
  supportedRange?: string;
  /** `same` / `cross-line` / out-of-range / `unknown`; may be absent on old hosts. */
  relation?: string;
  indexedLine?: string;
  installedLine?: string;
}

/** One oversized file the size cap dropped. */
export interface ClientLargeFile {
  path: string;
  size: number;
  sizeText: string;
  shareOfScanned?: number;
  shareOfLanguage?: number;
  language?: { key: string; label: string; color: string } | null;
  minified?: { binary: boolean; suspect: boolean; avgLineLength: number } | null;
  generatedHint?: boolean;
}

/** The language breakdown with the oversized files held out of it. */
export interface ClientLanguages {
  rows: LanguageRowLike[];
  totalBytes: number;
  totalFiles: number;
  largeExcluded?: LanguageRowLike[];
  /** `builtin` means GitNexus was unavailable and the extension map filled in. */
  detector?: 'gitnexus' | 'builtin';
}

/** One touched file from the activity window. */
export interface ClientActivityFile {
  path: string;
  changes: number;
  insertions: number;
  deletions: number;
  lastChange: string;
  verdict: string;
}

/** One file inside a commit's file list, with the lines it gained and lost. */
export interface ClientCommitFileDelta {
  path: string;
  insertions: number;
  deletions: number;
}

/** One commit in the activity timeline. */
export interface ClientActivityCommit {
  sha: string;
  shortSha?: string;
  date: string;
  author: string;
  subject: string;
  files: number;
  insertions: number;
  deletions: number;
  verdict: string;
  /** Parent SHAs, first parent first; empty for a root commit. */
  parents?: string[];
  /** Branches, remotes and tags pointing here (`main`, `origin/main`, `tag: v0.1.9`). */
  refs?: string[];
  /** The files the commit touched; capped by the host for a pathological commit. */
  changed?: ClientCommitFileDelta[];
  /** True when `changed` is shorter than the commit's real file count. */
  filesTruncated?: boolean;
}

/** One activity × index cross-tab row. */
export interface ClientActivityCrossRow {
  verdict: string;
  files: number;
  changes: number;
  insertions: number;
  deletions: number;
}

/**
 * Shared with the host through `types/wire.d.ts`: the shapes that must not drift.
 * The aliases keep the client's `Client*` names, so every existing import still works.
 */
export type ClientFileHistoryCommit = FileHistoryCommit;
export type ClientFileHistory = FileHistory;
export type ClientCommitDiff = CommitDiff;

/** Changes since the index's recorded baseline. */
export interface ClientActivityBaseline {
  ref?: string | null;
  /** `window` means the index recorded no commit and the window start was used. */
  source?: 'index' | 'window';
  available?: boolean;
  shortSha?: string | null;
  date?: string | null;
  subject?: string | null;
  author?: string | null;
  commits?: number;
  files?: number;
  insertions?: number;
  deletions?: number;
  changedFiles?: ClientActivityFile[];
  reason?: string | null;
}

/** Recent git activity, crossed with the index. */
export interface ClientActivity {
  window?: { sinceDays?: number; truncated?: boolean };
  totals?: {
    commits?: number;
    authors?: number;
    bots?: number;
    files?: number;
    insertions?: number;
    deletions?: number;
    verdicts?: Record<string, number>;
    indexKnown?: boolean;
  };
  authors?: Array<{ name: string; email?: string; bot?: boolean; commits: number; files?: number }>;
  byChanges?: ClientActivityFile[];
  byRecency?: ClientActivityFile[];
  missingFiles?: ClientActivityFile[];
  branches?: Array<{ name: string; current?: boolean; lastCommitDate?: string | null }>;
  /** The branch the window was read on; absent on hosts older than the branch view. */
  currentBranch?: string | null;
  histogram?: { bucketDays: number; buckets: HistogramBucketLike[] } | null;
  cross?: { rows?: ClientActivityCrossRow[]; totalFiles?: number; totalChanges?: number };
  baseline?: ClientActivityBaseline | null;
  timeline?: ClientActivityCommit[];
  timelineTruncated?: boolean;
}

/** Coverage differences between a fresh scan and the index. */
export interface ClientIndexInfo {
  uncoveredCount?: number;
  uncoveredSample?: Array<{ path: string; size: number }>;
  staleCount?: number;
  staleSample?: string[];
  dirtyPaths?: string[];
}

/**
 * The state of a project's `.gitnexus`, as the host decided it.
 *
 * `owned` is the only state in which GitNexus will build anything; `unowned`, `foreign`
 * and `invalid_storage` are the blocked states whose only remedy is a full rebuild, and
 * `unknown` means the directory could not be read at all.
 */
export interface ClientStorageState {
  state: 'missing' | 'empty' | 'owned' | 'unowned' | 'foreign' | 'invalid_storage' | 'unknown';
  manifest?: 'gitnexus.json' | 'meta.json' | null;
  usable?: boolean;
  hasCodeIndexDB?: boolean;
  foreignRepoPath?: string | null;
  foreignStoragePath?: string | null;
  reason?: string | null;
}

/** The subset of the host report this half renders. */export interface ClientReport {
  repo?: {
    path?: string;
    name?: string;
    indexed?: boolean;
    /**
     * What state `.gitnexus` is in, in GitNexus's own vocabulary plus `unknown`.
     *
     * Absent on a host that predates 0.1.11 and on reports the client seeds for a
     * project with no index; treat absence as `missing`.
     */
    storage?: ClientStorageState;
    /** `false` for a folder with no `.git`; such a directory can still be indexed with `--skip-git`. */
    hasGit?: boolean;
    indexedAt?: string | null;
    lastCommit?: string | null;
    branch?: string | null;
    metaFile?: string | null;
    registered?: boolean;
  };
  analyzer?: { gitnexusVersion: string | null; primitives: string };
  cap?: ClientCap;
  totals?: ClientTotals;
  graph?: ClientGraph | null;
  capabilities?: Record<string, ClientCapability>;
  staleness?: ClientStaleness;
  provenance?: ClientProvenance | null;
  compatibility?: ClientCompatibility | null;
  graphQuality?: ClientGraphQuality | null;
  warnings?: ClientWarning[];
  languages?: ClientLanguages | null;
  activity?: ClientActivity | null;
  largeFiles?: ClientLargeFile[];
  index?: ClientIndexInfo;
  attribution?: { oversizeShareOfScanned?: number };
  toolchain?: ClientToolchain | null;
}

/** One maintenance command handed to the operator. */
export interface ClientMaintenanceCommand {
  mode: string;
  label: string;
  when: string;
  argv: string;
  shell: string;
  destructive: boolean;
  caveat: string | null;
}

/**
 * Whether GitNexus is present, as the host probed it.
 *
 * The panel offers to install only when the verdict is not `ready`, and it shows the
 * command **first**. "Let me install it for you" is a much larger decision than "here is
 * the command" — a few hundred megabytes and the package's build scripts running on this
 * machine — so it must not be the default an operator reaches for by accident.
 */
export interface ClientToolchain {
  packageRoot: string | null;
  packageVersion: string | null;
  cli: { present: boolean; source?: string; viaNode?: boolean };
  verdict: 'ready' | 'library-only' | 'absent' | 'unknown';
}

/** The host's self-diagnosis, as the `/api/gitnexus/doctor` route reports it. */
export interface ClientDoctor {
  plugin: { name: string; version: string };
  runtime: {
    node: string;
    platform: string;
    pathPresent: boolean;
    pathEntries: number;
    home: string | null;
  };
  toolchain: {
    verdict: string;
    packageRoot: string | null;
    packageVersion: string | null;
    cli: { present: boolean; path: string | null; source: string | null; probedDirs: number | null };
  };
  install: { prefix: string; present: boolean; version: string | null; linkCommand: string | null };
  index:
    | {
        state: string;
        manifest: 'gitnexus.json' | 'meta.json' | null;
        hasCodeIndexDB: boolean;
        usable: boolean;
        foreignRepoPath: string | null;
        foreignStoragePath: string | null;
        reason: string | null;
        repo: string;
      }
    | null;
  hints: string[];
}

/** One project under the current workspace, indexed or not. */
export interface ClientProject {
  path: string;
  name: string;
  /** Path relative to the workspace; empty for the workspace itself. */
  relPath: string;
  /** `index`, `git` (no index yet), or the workspace itself when it is a container. */
  kind: 'index' | 'git' | 'workspace';
  hasGit: boolean;
  direction: 'self' | 'descendant';
  depth: number;
  indexedAt: string | null;
  lastCommit: string | null;
  branch: string | null;
  stats: {
    files: number;
    nodes: number;
    edges: number;
    communities: number;
    processes: number;
    embeddings: number;
  } | null;
  /** Whether `.gitnexus/lbug` exists beside the manifest. */
  complete: boolean;
  metaFile: string | null;
}

/** The host's answer to “which projects live under this workspace?”. */
export interface ClientProjectList {
  root: string;
  projects: ClientProject[];
  visited: number;
  truncated: boolean;
  readAt?: string;
}

/** The maintenance payload that rides along with a report. */
export interface ClientMaintenance {
  commands?: ClientMaintenanceCommand[];
  rationale?: string[];
  /**
   * Absent on hosts that predate `force=1`. The full-rebuild button is gated on it:
   * against such a host the flag is ignored, so the button would run an incremental
   * refresh under a full-rebuild label.
   */
  supportsForce?: boolean;
  /**
   * Absent on hosts that predate `mode=repair-fts`. The repair control is gated on it
   * for the same reason as `supportsForce`: an older route has no such mode, so the
   * button would claim to repair and silently run a plain incremental refresh.
   */
  supportsRepair?: boolean;
  /**
   * The directory has no `.git`, so every command carries `--skip-git` and the normal
   * action is a re-analysis rather than an incremental refresh. Absent on older hosts.
   */
  skipGit?: boolean;
}

/**
 * One changed path, as the host's delta engine classified it.
 *
 * `excluded` is a change the index's own policy would skip on refresh too — an
 * oversized file — so it is listed for honesty but never counted as a reason to
 * refresh, and the panel must not present it as one.
 */
export interface ClientDeltaEntry {
  path: string;
  kind: 'modified' | 'added' | 'deleted' | 'excluded';
  reason: string | null;
}

/**
 * The Tier 0 verdict: would re-analysing change the index?
 *
 * `comparable: false` is a real answer, not an error — a project with no index, a
 * legacy manifest without `fileHashes`, or an unusable git history all land here with
 * a `notes` explanation, and the panel then simply does not gate the refresh.
 */
export interface ClientDelta {
  indexed: boolean;
  comparable: boolean;
  basis: 'index' | 'worktree' | null;
  indexedCommit: string | null;
  headCommit: string | null;
  entries: ClientDeltaEntry[];
  counts: {
    checked: number;
    hashed: number;
    unchanged: number;
    modified: number;
    added: number;
    deleted: number;
    excluded: number;
  };
  needsRefresh: boolean;
  /**
   * Whether the verdict is anchored to the index's own commit. Absent on an older
   * host; treat that as `true` so a missing field cannot disable the gate by accident.
   */
  certain?: boolean;
  truncated: boolean;
  notes: string[];
  /**
   * Whether symbol-level attribution applies to this change set. Absent on hosts before
   * 0.1.12; an absent value must not produce a notice the host never sent.
   */
  attribution?: 'symbols' | 'not-applicable' | 'unknown';
  /** Absent on hosts before the advice field; the UI falls back to needsRefresh. */
  advice?: {
    tier: 'none' | 'incremental' | 'reanalyze' | 'rebuild' | 'init' | 'unknown';
    label: string;
    reason: string;
  } | null;
  durationMs: number;
  readAt: string;
}

/**
 * One symbol the change set put at risk, and the references still pointing at it.
 *
 * `filePath` and `startLine` are where the symbol was *when the index was built* — for a
 * deleted file that location no longer exists, which is exactly what the bucket means.
 */
export interface ClientRiskHit {
  symbol: {
    id: string;
    kind: string;
    name: string;
    filePath: string | null;
    startLine: number | null;
    community: string | null;
  };
  incoming: number;
  callers: Array<{ type: string; fromFile: string | null; fromName: string | null }>;
  crossCommunity: boolean;
}

/**
 * The tracker's verdict about the current change set.
 *
 * `evaluated: false` is not a failure and not a clean result: it means the index could not be
 * asked (unusable store, timeout, incomplete change set). The panel says so in those words.
 */
export interface ClientRiskReport {
  evaluated: boolean;
  verdict: 'broken' | 'exposed' | 'clear' | 'unknown';
  reason: string | null;
  counts: { broken: number; exposed: number; blind: number; crossCommunity: number };
  broken: ClientRiskHit[];
  exposed: ClientRiskHit[];
  blind: Array<{ path: string; kind: string; reason: 'no-symbols' | 'not-in-index' }>;
  truncated: boolean;
  notes: string[];
}

/** What `GET /api/gitnexus/risk` returns: the report, the host's sentence, and liveness. */
export interface ClientRisk {
  risk: ClientRiskReport | null;
  /** `formatRisk` output, rendered as the body so the wording lives in one place. */
  text: string | null;
  /** The one-line form a graph tool appends. */
  line: string | null;
  watching: boolean;
  live: boolean;
  degraded: string | null;
  busy: boolean;
  delta: {
    comparable: boolean;
    certain: boolean;
    needsRefresh: boolean;
    counts: { modified: number; added: number; deleted: number; excluded: number };
    /** The head of the change set, so the card can name files instead of only counting them. */
    files?: Array<{ path: string; kind: 'modified' | 'added' | 'deleted' | 'excluded' }>;
  } | null;
  /** Paths the watcher saw change, newest first; the live half of "what is being edited". */
  recent?: Array<{ path: string; at: string }>;
  lastChangeAt?: string | null;
  version: number;
}

/** One file the dirty window observed, and how often its content actually changed. */
export interface ClientLedgerFile {
  path: string;
  kind: 'modified' | 'added' | 'deleted';
  firstSeenAt: string;
  lastSeenAt: string;
  changes: number;
  inIndex: boolean;
}

/**
 * What `GET /api/gitnexus/ledger` returns.
 *
 * `ledger: null` is the "no window yet" state — a clean tree, not "nothing changed":
 * a window opens on the first non-empty comparison, so a session that never dirtied
 * the tree has nothing to report and says so.
 */
export interface ClientLedgerPayload {
  repo: string;
  tracking: boolean;
  degraded: string | null;
  ledger: {
    repoPath: string;
    windowId: string;
    openedAt: string;
    closedAt: string | null;
    closeReason: 'clean' | 'head' | 'idle' | null;
    files: ClientLedgerFile[];
    counts: { modified: number; added: number; deleted: number; unindexed: number };
    excluded: number;
    truncated: boolean;
    evidence: 'hash' | 'pending';
  } | null;
  pending: string[];
  version: number;
}
/** A drawn node: a community in the overview, a symbol in a drill-down. */
export interface ClientGraphNode {
  id: string;
  kind: string;
  name: string;
  filePath: string | null;
  startLine: number | null;
  /** Community nodes only. */
  symbolCount?: number;
  /** Community nodes only: the member file with the most symbols, when the host sends it. */
  representativeFile?: string | null;
}

export interface ClientGraphEdge {
  source: string;
  target: string;
  type: string;
  weight: number;
}

/**
 * One bounded projection from the host.
 *
 * `truncated` and `total` are part of the payload, not diagnostics: a view that cannot
 * say how much it left out is a view that can be mistaken for the whole graph.
 */
export interface ClientGraphProjection {
  view: 'communities' | 'community' | 'symbols';
  scope: string | null;
  nodes: ClientGraphNode[];
  edges: ClientGraphEdge[];
  total: number;
  truncated: boolean;
  budget: { nodes: number; edges: number };
  notes: string[];
  readAt: string;
}

/** What the graph card needs from the panel. */
export interface GraphViewState {
  projection: ClientGraphProjection | null;
  loading: boolean;
  error: string | null;
  /**
   * Whether the host actually serves the graph route.
   *
   * `missing` is a deployment state, not a failure: a client can hot-reload ahead of the
   * host, and the route is then simply not mounted. It has to be distinguishable from
   * "still loading" — the first version collapsed both into `projection === null` and
   * the card sat on 读取中… forever, which reads as a hang rather than as "restart DSH".
   */
  routeState: 'unknown' | 'ready' | 'missing';
  /**
   * The host's sentence about index freshness, or null/absent when there is nothing to say.
   *
   * Carried on this card rather than in the gate's own card on purpose: the graph is the
   * surface that silently answers from a snapshot, so it is the one that has to admit
   * when the snapshot is behind. Null means "fresh, or not measured" — both render as no
   * banner, and neither is a claim the client makes up on its own.
   *
   * Optional, and that is the compatible shape rather than an oversight: a host older than
   * this batch simply omits the field, and "absent" has to mean the same thing as "null"
   * (nothing known) instead of breaking the card.
   */
  staleNotice?: string | null;
  /** The community being drilled into, or null for the overview. */
  scope: string | null;
  onOpenCommunity: (id: string) => void;
  onOpenSymbols: () => void;
  onBack: () => void;
  onReload: () => void;
  onOpenSymbol: (node: ClientGraphNode) => void;
}

/**
 * A refresh the panel started, as the host reports it.
 *
 * `state` is a union rather than a boolean because the interesting outcomes are the
 * ones that are neither success nor failure: `denied` means the sandbox refused and
 * this plugin will not escalate, `unavailable` means the deployment has no shell or no
 * GitNexus — an operator acts on those differently from a crash.
 */
export interface ClientAnalyzeRun {
  state: 'unavailable' | 'running' | 'done' | 'failed' | 'timed-out' | 'cancelled' | 'denied';
  /** Whether this run was the `--force` full rebuild. Older hosts omit it. */
  force?: boolean;
  /** Whether this run repaired the search indexes (`--repair-fts`). Older hosts omit it. */
  repairFts?: boolean;
  command: string;
  startedAt: number;
  finishedAt: number | null;
  exitCode: number | null;
  message: string | null;
  output: string;
  /**
   * Whether the host is still writing the index's commit baseline.
   *
   * A confined shell cannot start `git`, so the analyzer leaves `lastCommit` empty and the
   * refresh gate can only answer "无法确认". The host fills that field in after the run
   * finishes; this flag is what keeps the poll alive until the answer arrives. Absent on
   * older hosts — and then nothing is pending either.
   */
  anchoring?: boolean;
  // The host also reports a structured `anchor: {verdict, commit, dirtyPaths, dirtyCount,
  // message}` on the same payload. Deliberately not declared here: the panel shows the
  // host's sentence as-is, so a second copy of the verdict shape would be a type nobody
  // reads (the audit called that out). The verdict exists for the host and for anything
  // else reading the route; a client that wants a badge should read it from the wire and
  // declare it then.
}

/**
 * The GitNexus web server's state, as the host reports it.
 *
 * The SPA is the 3D view this panel now relies on instead of drawing one itself, so
 * "is it running" is not a detail — the card has to say whether the operator can open
 * it, and when not, why. `repoResolvable` is separate from `state === 'ready'` because
 * a server can be running perfectly well while holding another repository's registry;
 * in that case there is nothing useful to embed and the card must say so rather than
 * open a 3D view of the wrong code.
 */
export interface ClientWebViewStatus {
  state: 'stopped' | 'starting' | 'ready' | 'failed' | 'unavailable';
  repoPath: string;
  /** The embeddable SPA URL, or null when there is nothing to open. */
  url: string | null;
  port: number | null;
  /** `managed` is this plugin's child process; `adopted` was already running. */
  owner: 'managed' | 'adopted' | null;
  repoResolvable: boolean;
  registryHome: string | null;
  command: string | null;
  startedAt: number | null;
  message: string | null;
  output: string;
  /**
   * What the AI settings injection did.
   *
   * `injected` means the page this plugin served already carries the provider, key and
   * model in its `sessionStorage` seed, so the SPA's 设置 dialog opens pre-filled. The
   * key itself is never part of the status.
   */
  ai: {
    injected: boolean;
    provider: string | null;
    model: string | null;
    baseUrl: string | null;
    reason: string | null;
  };
}

/**
 * One keyword hit from the graph search.
 *
 * `kind` is GitNexus's node label (Function, Class, File, …), not a translated
 * category: preserving the index's own vocabulary is what lets a reader compare a
 * hit against `context`/`impact` output.
 */
export interface ClientSearchHit {
  kind: string;
  name: string;
  filePath: string;
  startLine: number | null;
  endLine: number | null;
}

/**
 * The slice of the right-sidebar controller this panel uses to open a file.
 *
 * `openResource` is the public navigation method: it claims a `dsh-resource://`
 * address and reveals the column. `openResourceIn` is the session-targeted variant
 * the controller also implements; the panel prefers it so a click lands in the
 * session whose tab it belongs to, not merely the one on screen.
 */
export interface SidebarRightOpenOptions {
  params?: Record<string, unknown>;
}

export interface SidebarRightApi {
  openResource(address: string, options?: SidebarRightOpenOptions): void;
  openResourceIn?(sessionId: string, address: string, options?: SidebarRightOpenOptions): void;
}

export type OpenResource = (address: string, options?: SidebarRightOpenOptions) => void;
export type OpenResourceIn = (
  sessionId: string,
  address: string,
  options?: SidebarRightOpenOptions,
) => void;

/** The search card's state, supplied by `CoveragePanel` and rendered by the view. */
export interface SearchViewState {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  searching: boolean;
  error: string | null;
  /** `graph` for the index query, `text` for the source fallback. */
  mode: 'graph' | 'text' | null;
  /** `null` until a search has run; `[]` means it ran and found nothing. */
  results: ClientSearchHit[] | null;
  /** Open a hit in the platform's file viewer at its line. */
  onOpen: (hit: ClientSearchHit) => void;
  total: number;
  truncated: boolean;
  /**
   * Whether the host's FTS content pass ran for this query.
   *
   * A `false` here means the results are names and paths only, and the card must say
   * so instead of implying the absence of content matches is an absence of content.
   */
  contentSearch: boolean;
  warning: string | null;
  copied: string | null;
  onCopy: (hit: ClientSearchHit) => void;
}

/**
 * An install of GitNexus the panel started.
 *
 * The same states as a refresh minus the ones that cannot happen: an install never
 * reports `denied` for a *permission* the operator could grant in the session — a
 * sandbox refusal is reported and not retried, exactly like everywhere else.
 */
export interface ClientInstallRun {
  state: 'unavailable' | 'running' | 'done' | 'failed' | 'timed-out' | 'cancelled' | 'denied';
  command: string;
  prefix: string;
  startedAt: number;
  finishedAt: number | null;
  exitCode: number | null;
  message: string | null;
  output: string;
}

/** Which context props the slot actually supplied. */
export interface ContextDiagnostic {
  present: string[];
  absent: string[];
}

/** A `StateDot` state, named so helpers and components agree on the union. */
export type DotState = 'done' | 'warning' | 'error' | 'idle' | 'ongoing';

/**
 * What the slot supplies to this panel.
 *
 * Every member is optional and every hook is probed with `typeof … === 'function'`
 * before it is called, because which standard props arrive depends on which sibling
 * packages the host has mounted. `useSessions` is the one that actually carries a
 * session's `cwd` — read off `dsh-client-ui-sidebar-files`, whose body sits in this
 * same slot and needs the same answer. An earlier revision guessed at
 * `useWorkspaces` and rendered "未解析到工作区": a hook that exists is not the same
 * as the hook that carries the value.
 */
export interface SlotProps {
  /** Set when a caller opened the tab for a specific project. */
  params?: { repo?: string };
  sessionId?: string;
  /** Snapshot selector over sessions; `byId[sessionId].cwd` is the project path. */
  useSessions?: <T>(selector: (snapshot: { byId?: Record<string, { cwd?: string }> }) => T) => T;
  /** Snapshot selector over the workspace list, matched by `sessionIds`. */
  useWorkspaces?: <T>(
    selector: (snapshot: {
      /** DSH 0.4 WorkspaceSnapshot: WorkspaceView carries its main directory as `path`. */
      items?: Array<{ sessionIds?: string[]; path?: string }>;
      /** Pre-0.4 snapshot shape, still accepted by the resolver as a fallback. */
      workspaces?: Array<{ sessionIds?: string[]; cwd?: string }>;
    }) => T,
  ) => T;
  useTabInfo?: () => unknown;
}

/** One language as the client reads it. Mirrors the host report's row. */
export interface LanguageRowLike {
  key: string;
  label: string;
  color: string;
  bytes: number;
  files: number;
}

/** One drawn segment of the stacked bar. */
export interface StackSegment {
  key: string;
  label: string;
  color: string;
  percent: number;
}

export interface HistogramBucketLike {
  label: string;
  commits: number;
  insertions: number;
  deletions: number;
}

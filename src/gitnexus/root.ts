/**
 * Locate the installed GitNexus package and reuse its own scan primitives.
 *
 * WHY REUSE INSTEAD OF REIMPLEMENT
 * --------------------------------
 * "Which files did GitNexus skip?" has exactly one correct answer: the set
 * `walkRepositoryPaths` produced during `analyze`. Reimplementing that decision
 * here would drift from it silently — the plugin would report a large-file list
 * that no longer matches the index, and nothing would fail loudly.
 *
 * `gitnexus/package.json` declares no `exports` map, so its `dist/**` files are
 * deep-importable. That is what makes reuse possible; it is also why every entry
 * point below is guarded. If a future release closes the exports map or renames a
 * module, `loadScanPrimitives` returns `null` and the caller falls back to the
 * local scan (`./scan-fallback.js`) rather than throwing.
 */

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Deep paths inside the `gitnexus` package that this plugin depends on. */
const DIST = Object.freeze({
  walker: 'dist/core/ingestion/filesystem-walker.js',
  maxFileSize: 'dist/core/ingestion/utils/max-file-size.js',
  ignore: 'dist/config/ignore-service.js',
});

/** What a caller may say about where to look for the installed package. */
export interface RootDiscoveryOptions {
  env?: NodeJS.ProcessEnv;
  moduleUrl?: string;
  discover?: boolean;
  /**
   * The prefix a panel-authorised install wrote to. Consulted before PATH and the
   * declared dependency, because it is the only copy whose version the plugin
   * chose — and, after an install from the panel, the only copy on the machine.
   */
  managedPrefix?: string;
  /**
   * Platform whose install layouts the environment-free fallback consults. Defaults to
   * the running one; tests pin it so a fixture means the same thing on every host.
   */
  platform?: NodeJS.Platform;
  /**
   * Home directory override for that fallback. Normally derived without the
   * environment at all — see `fallbackLocations`.
   */
  home?: string;
  /**
   * Set `false` to disable the fallback. Tests use it to keep a probe hermetic.
   */
  fallback?: boolean;
}

/** Prefix directories (the parent of `node_modules`) and the shim directories beside them. */
export interface FallbackLocations {
  prefixes: string[];
  binDirs: string[];
}

export interface FallbackOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  home?: string;
  moduleUrl?: string;
}

/** Directory of one module url, or `null` when it cannot be read as a path. */
function safeDirname(moduleUrl: string): string | null {
  try {
    return path.dirname(new URL(moduleUrl).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  } catch {
    return null;
  }
}

/**
 * The home directory, derived from this module's own path before the environment.
 *
 * WHY NOT `os.homedir()` FIRST
 * ---------------------------
 * A DSH deployment runs plugin code with `process.env` emptied, and libuv answers
 * `os.homedir()` out of that environment: the result is either missing or a
 * synthesized `undefined`-rooted path. The plugin's own location is the one anchor
 * that survives, because it is a real path the loader already resolved —
 * `<home>/.dsh/profiles/<profile>/node_modules/<plugin>/lib/…` names the home
 * directory without reading anything.
 */
function resolveHome(options: FallbackOptions): string | null {
  if (typeof options.home === 'string' && options.home !== '') return options.home;

  let dir = safeDirname(options.moduleUrl ?? import.meta.url);
  while (dir !== null) {
    if (path.basename(dir) === '.dsh') return path.dirname(dir);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  try {
    const home = os.homedir();
    // A scrubbed environment produces `undefined`-rooted answers; none of them is a
    // home directory.
    if (typeof home === 'string' && home !== '' && !/(^|[\\/])undefined([\\/]|$)/.test(home)) return home;
  } catch {
    /* no home to speak of */
  }
  return null;
}

/** The home directory this plugin inferred, or `null`. Exposed for the doctor surface. */
export function inferredHome(options: FallbackOptions = {}): string | null {
  return resolveHome(options);
}

/** Version directories (`v24.18.1`) directly under `base`, if it exists. */
function versionDirs(base: string): string[] {
  try {
    return readdirSync(base, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^v?\d+\.\d+\.\d+$/.test(entry.name))
      .map((entry) => path.join(base, entry.name))
      .slice(0, 16);
  } catch {
    return [];
  }
}

/**
 * The settled install locations for a platform, probed without reading `PATH`.
 *
 * WHY THIS EXISTS
 * ---------------
 * A PATH-only probe assumes the process was handed an environment, and that
 * assumption is false under a DSH host: `process.env.PATH` is absent, the PATH loop
 * examined zero directories, and the panel reported "本机没有 GitNexus" on a machine
 * whose global `gitnexus` was installed and runnable. `probedDirs: 0` was the only
 * clue. These layouts are where npm and the nvm family actually write, and they cost
 * a handful of `stat` calls when PATH already answered.
 *
 * The list is a rescue, not a replacement: callers append it after PATH, so on a
 * normal machine a PATH hit still wins and this adds nothing visible.
 */
export function fallbackLocations(options: FallbackOptions = {}): FallbackLocations {
  const env = options.env ?? {};
  const platform = options.platform ?? process.platform;
  const home = resolveHome(options);
  const prefixes: string[] = [];
  const binDirs: string[] = [];

  if (platform === 'win32') {
    const push = (dir: string): void => {
      prefixes.push(dir);
      binDirs.push(dir);
    };
    if (typeof env.APPDATA === 'string' && env.APPDATA !== '') push(path.join(env.APPDATA, 'npm'));
    const programFiles = typeof env.ProgramFiles === 'string' && env.ProgramFiles !== '' ? env.ProgramFiles : 'C:\\Program Files';
    push(path.join(programFiles, 'nodejs'));
    if (home !== null) {
      push(path.join(home, 'AppData', 'Roaming', 'npm'));
      push(path.join(home, 'AppData', 'Local', 'Programs', 'nodejs'));
      // nvm-for-windows keeps the active tree behind a symlink; the forks disagree on
      // `NVM_HOME` (Roaming *or* Local) and on whether versions live under `tools\nvm`.
      push(path.join(home, 'AppData', 'Local', 'Author Software', 'nvm', '.nodejs'));
      push(path.join(home, 'AppData', 'Roaming', 'nvm', '.nodejs'));
      for (const base of [
        path.join(home, 'tools', 'nvm'),
        path.join(home, 'AppData', 'Roaming', 'nvm'),
        path.join(home, 'AppData', 'Local', 'nvm'),
        path.join(home, '.nvm'),
        path.join(home, '.nvm', 'versions', 'node'),
      ]) {
        for (const version of versionDirs(base)) push(version);
      }
      push(path.join(home, 'scoop', 'apps', 'nodejs', 'current'));
    }
  } else {
    prefixes.push('/usr/local/lib', '/usr/lib');
    binDirs.push('/usr/local/bin', '/usr/bin');
    if (home !== null) {
      prefixes.push(path.join(home, '.npm-global', 'lib'));
      binDirs.push(path.join(home, '.npm-global', 'bin'));
      for (const version of versionDirs(path.join(home, '.nvm', 'versions', 'node'))) {
        prefixes.push(path.join(version, 'lib'));
        binDirs.push(path.join(version, 'bin'));
      }
    }
  }

  return { prefixes: [...new Set(prefixes)], binDirs: [...new Set(binDirs)] };
}

/**
 * Candidate directories that may contain an installed `gitnexus` package.
 * Ordered most-specific first: an explicit override beats PATH discovery, which
 * beats a plain resolution from this package.
 *
 * Discovery always consults the real process environment for `PATH`, even when a
 * caller passes its own `env`. The `env` option governs *configuration*
 * (`GITNEXUS_MAX_FILE_SIZE`, `GITNEXUS_HOME`); which GitNexus is installed on this
 * machine is a fact about the machine, not a per-call setting, and letting a
 * sanitized env blank it out would silently downgrade every caller to the
 * fallback scan.
 *
 * @returns absolute candidate directories (not yet validated)
 */
function candidateRoots(options: RootDiscoveryOptions = {}): string[] {
  if (options.discover === false) return [];
  const override = options.env ?? {};
  // `{ ...process.env }` turns Node's case-insensitive env proxy into an ordinary
  // object, so on Windows the key is `Path` and `env.PATH` is `undefined` — the PATH
  // probe then looked at nothing and reported "not installed" on a machine where
  // `gitnexus` runs. Read every spelling, override first, like `toolchain.ts` does.
  const overridePath = override.PATH ?? override.Path ?? override.path;
  const env: NodeJS.ProcessEnv = { ...process.env, ...override };
  const pathValue = overridePath ?? process.env.PATH ?? process.env.Path ?? '';
  const roots: string[] = [];

  if (env.GITNEXUS_PACKAGE_ROOT) roots.push(env.GITNEXUS_PACKAGE_ROOT);

  // The copy this plugin installed. Ahead of PATH and the dependency because it is
  // the version the operator selected by installing; finding a different one later
  // would make the report describe a tree the refresh will not use.
  if (typeof options.managedPrefix === 'string' && options.managedPrefix !== '') {
    roots.push(path.join(options.managedPrefix, 'node_modules', 'gitnexus'));
  }

  // Probe every PATH entry for a sibling `node_modules/gitnexus` directly.
  //
  // Deliberately NOT "find the gitnexus shim, then derive its prefix": the shim
  // is `.ps1` under nvm4w, and `PATHEXT` on Windows does not list `.ps1`, so
  // shim-based discovery silently finds nothing on the very machines where the
  // CLI is most likely to be installed. Testing the directory is
  // extension-independent and needs no PATHEXT reasoning.
  //
  // One exception, measured on this machine: a directory that CARRIES the shim owns
  // the install the CLI actually runs, and an older copy sitting earlier on PATH wins
  // the plain scan. That produced a graph helper loading 1.6.6 against an index written
  // by 1.6.12 ("Database file version: 42, Current build storage version: 41"), so a
  // shim-bearing entry is probed first.
  const shimRoots: string[] = [];
  const plainRoots: string[] = [];
  for (const dir of pathValue.split(path.delimiter)) {
    if (dir === '') continue;
    const local = path.join(dir, 'node_modules', 'gitnexus');
    const hasShim =
      existsSync(path.join(dir, 'gitnexus.cmd')) ||
      existsSync(path.join(dir, 'gitnexus.exe')) ||
      existsSync(path.join(dir, 'gitnexus.ps1')) ||
      existsSync(path.join(dir, 'gitnexus'));
    (hasShim ? shimRoots : plainRoots).push(local);
    plainRoots.push(path.join(dir, '..', 'node_modules', 'gitnexus'));
    plainRoots.push(path.join(dir, '..', '..', 'node_modules', 'gitnexus'));
  }
  roots.push(...shimRoots, ...plainRoots);

  // nvm-for-windows keeps the real tree off PATH behind a junction.
  if (env.NVM_SYMLINK) roots.push(path.join(env.NVM_SYMLINK, 'node_modules', 'gitnexus'));
  if (env.NVM_HOME) roots.push(path.join(env.NVM_HOME, 'node_modules', 'gitnexus'));

  // Resolve from this package (a real dependency edge, if declared).
  try {
    const here = options.moduleUrl ? path.dirname(new URL(options.moduleUrl).pathname.replace(/^\/([A-Za-z]:)/, '$1')) : undefined;
    const req = createRequire(here ? path.join(here, 'noop.js') : import.meta.url);
    roots.push(path.dirname(req.resolve('gitnexus/package.json')));
  } catch {
    /* not resolvable from here — the other candidates may still work */
  }

  // Settled install locations, appended last and probed without reading `PATH`.
  //
  // A scrubbed environment is a real deployment, not a hypothetical: under DSH the
  // plugin process has no `PATH`, so the loop above walked zero directories and every
  // caller silently degraded to the fallback scan. Appending keeps a PATH hit
  // authoritative on a normal machine while giving a blind one something to find.
  if (options.fallback !== false) {
    for (const prefix of fallbackLocations({
      env: options.env,
      platform: options.platform,
      home: options.home,
      moduleUrl: options.moduleUrl,
    }).prefixes) {
      roots.push(path.join(prefix, 'node_modules', 'gitnexus'));
    }
  }

  return [...new Set(roots.map((r) => path.resolve(r)))];
}

/**
 * Resolve the GitNexus package root, or `null` when no usable install is found.
 *
 * The candidate list is cheap to build and expensive to probe: every call stats dozens
 * of paths, and a single panel load asks several times (coverage, languages, search and
 * graph helpers). A positive result is memoized for 30 s and re-validated with one
 * `existsSync` before reuse, so an uninstall cannot leave a dead path in place.
 *
 * `null` is deliberately NOT memoized: the panel's install flow writes the managed tree
 * and immediately re-reads the toolchain, and a cached "absent" would keep reporting
 * that for half a minute after a successful install.
 */
const ROOT_CACHE_TTL_MS = 30_000;
const ROOT_CACHE_MAX = 8;
const rootCache = new Map<string, { root: string; at: number }>();

function rootCacheKey(options: RootDiscoveryOptions): string {
  const override = options.env ?? {};
  const pathValue =
    override.PATH ??
    override.Path ??
    override.path ??
    process.env.PATH ??
    process.env.Path ??
    '';
  return [
    options.discover === false ? '0' : '1',
    options.managedPrefix ?? '',
    override.GITNEXUS_PACKAGE_ROOT ?? process.env.GITNEXUS_PACKAGE_ROOT ?? '',
    options.moduleUrl ?? '',
    options.platform ?? process.platform,
    options.home ?? '',
    options.fallback === false ? '0' : '1',
    pathValue,
  ].join('\u0000');
}

export function findGitnexusRoot(options: RootDiscoveryOptions = {}): string | null {
  const key = rootCacheKey(options);
  const hit = rootCache.get(key);
  if (hit !== undefined && Date.now() - hit.at < ROOT_CACHE_TTL_MS) {
    if (existsSync(hit.root)) return hit.root;
    rootCache.delete(key);
  }
  for (const root of candidateRoots(options)) {
    try {
      if (existsSync(path.join(root, 'package.json')) && existsSync(path.join(root, DIST.walker))) {
        if (rootCache.size >= ROOT_CACHE_MAX) rootCache.clear();
        rootCache.set(key, { root, at: Date.now() });
        return root;
      }
    } catch {
      /* unreadable candidate — keep looking */
    }
  }
  return null;
}

/**
 * Read the installed GitNexus version. Returned for provenance so a report can
 * state which analyzer produced the index it is judging.
 */
export function readGitnexusVersion(root: string): string | null {
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      version?: unknown;
    };
    return typeof pkg.version === 'string' ? pkg.version : null;
  } catch {
    return null;
  }
}

/** The URL a deep-imported `dist` module is loaded from. */
const distUrl = (root: string, relative: string): string => pathToFileURL(path.join(root, relative)).href;

/** `walkRepositoryPaths(repoPath, onProgress?, options?)` — GitNexus's own walk. */
export type WalkRepositoryPaths = (
  repoPath: string,
  onProgress?: unknown,
  options?: object,
) => Promise<Array<{ path: string; size: number }>>;

/** `createIgnoreFilter(repoPath, options?)` — the matcher `glob` is handed. */
export type CreateIgnoreFilter = (repoPath: string, options?: object) => Promise<unknown>;

/** The slice of the `glob` package this plugin calls. */
export type GlobFunction = (pattern: string, options: object) => Promise<string[]>;

/** `dist/core/ingestion/filesystem-walker.js`, as far as this plugin reads it. */
interface FilesystemWalkerModule {
  walkRepositoryPaths?: WalkRepositoryPaths;
}

/** `dist/core/ingestion/utils/max-file-size.js`. */
interface MaxFileSizeModule {
  getMaxFileSizeBytes?: () => number;
  DEFAULT_MAX_FILE_SIZE_BYTES?: number;
  MAX_FILE_SIZE_UPPER_BOUND_BYTES?: number;
}

/** `dist/config/ignore-service.js`. */
interface IgnoreServiceModule {
  createIgnoreFilter?: CreateIgnoreFilter;
}

/**
 * The `glob` package as resolved from GitNexus's own dependency tree: a named
 * `glob` export, or a default export carrying one. The runtime guard below is
 * what decides; these shapes only say what the guard is looking for.
 */
interface GlobModule {
  glob?: GlobFunction;
  default?: GlobModule;
}

/**
 * The scan primitives this plugin reuses, all sourced from one GitNexus install.
 */
export interface ScanPrimitives {
  gitnexusRoot: string;
  gitnexusVersion: string | null;
  glob: GlobFunction;
  createIgnoreFilter: CreateIgnoreFilter;
  walkRepositoryPaths: WalkRepositoryPaths;
  getMaxFileSizeBytes: () => number;
  DEFAULT_MAX_FILE_SIZE_BYTES: number;
  MAX_FILE_SIZE_UPPER_BOUND_BYTES: number;
  source: 'gitnexus' | 'fallback';
}

/** What a caller may override when loading the primitives. */
export interface LoadScanPrimitivesOptions extends RootDiscoveryOptions {
  root?: string;
}

/**
 * Load GitNexus's own scan primitives by deep-importing its dist modules.
 *
 * Every exported member is validated before use: a partial or reshaped module
 * degrades to the fallback rather than producing a wrong answer.
 *
 * @returns `null` when reuse is not possible.
 */
export async function loadScanPrimitives(
  options: LoadScanPrimitivesOptions = {},
): Promise<ScanPrimitives | null> {
  const root = options.root ?? findGitnexusRoot(options);
  if (root === null) return null;

  try {
    const [walker, maxSize, ignore] = await Promise.all([
      import(distUrl(root, DIST.walker)) as Promise<FilesystemWalkerModule>,
      import(distUrl(root, DIST.maxFileSize)) as Promise<MaxFileSizeModule>,
      import(distUrl(root, DIST.ignore)) as Promise<IgnoreServiceModule>,
    ]);

    const createIgnoreFilter = ignore.createIgnoreFilter;
    const walkRepositoryPaths = walker.walkRepositoryPaths;
    const getMaxFileSizeBytes = maxSize.getMaxFileSizeBytes;
    const DEFAULT_MAX_FILE_SIZE_BYTES = maxSize.DEFAULT_MAX_FILE_SIZE_BYTES;

    if (
      typeof createIgnoreFilter !== 'function' ||
      typeof walkRepositoryPaths !== 'function' ||
      typeof getMaxFileSizeBytes !== 'function' ||
      typeof DEFAULT_MAX_FILE_SIZE_BYTES !== 'number'
    ) {
      return null;
    }

    // `glob` is resolved from GitNexus's own dependency tree so the version that
    // built the ignore filter is the version that consumes it.
    const req = createRequire(path.join(root, 'package.json'));
    const globModule = (await import(pathToFileURL(req.resolve('glob')).href)) as GlobModule;
    const glob = globModule.glob ?? globModule.default?.glob ?? globModule.default;
    if (typeof glob !== 'function') return null;

    return {
      gitnexusRoot: root,
      gitnexusVersion: readGitnexusVersion(root),
      glob,
      createIgnoreFilter,
      walkRepositoryPaths,
      getMaxFileSizeBytes,
      DEFAULT_MAX_FILE_SIZE_BYTES,
      MAX_FILE_SIZE_UPPER_BOUND_BYTES:
        typeof maxSize.MAX_FILE_SIZE_UPPER_BOUND_BYTES === 'number'
          ? maxSize.MAX_FILE_SIZE_UPPER_BOUND_BYTES
          : DEFAULT_MAX_FILE_SIZE_BYTES,
      source: 'gitnexus',
    };
  } catch {
    return null;
  }
}

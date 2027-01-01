/**
 * The "why can't it see GitNexus?" answer, in one object.
 *
 * WHY THIS EXISTS
 * ---------------
 * Every field failure this plugin has had was a diagnosis problem, not an engine
 * problem: a machine where `gitnexus` ran while the panel said "absent" (the process
 * was handed no `PATH`), a panel install that died during the tree-sitter build and
 * left an empty tree, a `.gitnexus` owned by another checkout, a node distribution
 * the PATH probe never reached. Explaining any one of those took a hand-written audit
 * of the process environment, the filesystem layout and the manifests — which is the
 * work this module automates.
 *
 * It reads. It never spawns, installs, or repairs: the plugin's own process is usually
 * the one that is *not* allowed to write where the fix belongs, so the only action it
 * offers is a command the operator can paste.
 */

import fs from 'node:fs';
import path from 'node:path';
import { defaultInstallPrefix } from './install.js';
import { fallbackLocations, inferredHome, readGitnexusVersion } from './root.js';
import { readStorageState, type StorageStateReport } from './storage-state.js';
import { readToolchainStatus } from './toolchain.js';

export interface DoctorOptions {
  /** Repository to inspect. Defaults to the process working directory. */
  repo?: string;
  /** The tree a panel-authorised install writes to. */
  managedPrefix?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  home?: string;
  moduleUrl?: string;
}

/** The CLI as the probe saw it, flattened so the shape is JSON-clean. */
export interface DoctorCli {
  present: boolean;
  path: string | null;
  source: string | null;
  probedDirs: number | null;
}

export interface DoctorReport {
  plugin: { name: string; version: string };
  runtime: {
    node: string;
    platform: string;
    pathPresent: boolean;
    pathEntries: number;
    home: string | null;
    /** Where the plugin would look without a PATH. */
    fallbackPrefixes: number;
  };
  toolchain: {
    verdict: string;
    packageRoot: string | null;
    packageVersion: string | null;
    cli: DoctorCli;
  };
  install: {
    prefix: string;
    present: boolean;
    version: string | null;
    /** The one command that would point the managed prefix at the existing tree. */
    linkCommand: string | null;
  };
  index: (StorageStateReport & { repo: string }) | null;
  hints: string[];
}

/** The plugin's own manifest, read from beside `lib/` rather than importing JSON. */
function readPluginManifest(moduleUrl?: string): { name: string; version: string } {
  // `lib/gitnexus/doctor.js` → `../../package.json` is the plugin manifest; the shorter
  // relative form is kept for a build that emitted beside it at a different depth.
  const candidates = moduleUrl === undefined
    ? [new URL('../../package.json', import.meta.url), new URL('../package.json', import.meta.url)]
    : [new URL('../../package.json', moduleUrl)];
  for (const url of candidates) {
    try {
      const raw = JSON.parse(fs.readFileSync(url, 'utf8')) as { name?: unknown; version?: unknown };
      return {
        name: typeof raw.name === 'string' ? raw.name : 'dsh-gitnexus-plus',
        version: typeof raw.version === 'string' ? raw.version : 'unknown',
      };
    } catch {
      /* try the next location */
    }
  }
  return { name: 'dsh-gitnexus-plus', version: 'unknown' };
}

/** The command that turns the managed prefix into a pointer, per platform. */
export function linkCommandFor(prefix: string, packageRoot: string, platform: NodeJS.Platform): string {
  const target = path.join(prefix, 'node_modules', 'gitnexus');
  return platform === 'win32'
    ? `mklink /J "${target}" "${packageRoot}"`
    : `ln -s "${packageRoot}" "${target}"`;
}

/** Read everything the panel and the model need to explain a "not detected" answer. */
export function diagnose(options: DoctorOptions = {}): DoctorReport {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const pathValue = env.PATH ?? env.Path ?? env.path ?? '';
  const pathEntries = pathValue.split(path.delimiter).filter((entry) => entry !== '');
  const home = inferredHome({ env, platform, home: options.home, moduleUrl: options.moduleUrl });

  const status = readToolchainStatus({
    env,
    platform,
    home: options.home,
    moduleUrl: options.moduleUrl,
    managedPrefix: options.managedPrefix,
  });

  // `defaultInstallPrefix` falls back to `os.homedir()`, which is a scrubbed environment's
  // most famous lie. A home inferred from this module's own path is the better answer.
  const prefix =
    options.managedPrefix ??
    (home === null ? defaultInstallPrefix(env) : path.join(home, '.dsh', 'gitnexus-plus', 'gitnexus'));
  const packageDir = path.join(prefix, 'node_modules', 'gitnexus');
  const installed = (() => {
    try {
      return fs.existsSync(path.join(packageDir, 'package.json'));
    } catch {
      return false;
    }
  })();
  const installedVersion = installed ? readGitnexusVersion(packageDir) : null;

  const repo = path.resolve(options.repo ?? process.cwd());
  let index: DoctorReport['index'] = null;
  try {
    index = { ...readStorageState(repo), repo };
  } catch {
    index = null;
  }

  const cli: DoctorCli =
    status.cli.present === true
      ? { present: true, path: status.cli.cliPath, source: status.cli.source, probedDirs: null }
      : { present: false, path: null, source: null, probedDirs: status.cli.probedDirs };

  const hints: string[] = [];
  if (!pathValue.trim()) {
    hints.push(
      '当前进程环境里没有 PATH —— 插件无法按常规方式找全局安装，只能探测已知落点（npm 前缀、nvm 版本目录）。' +
        '如需指定：GITNEXUS_PACKAGE_ROOT=库目录，GITNEXUS_CLI=可执行文件。',
    );
  }
  if (status.verdict === 'unknown') {
    hints.push('既没有 PATH 可探测，也没在已知落点找到 GitNexus —— 不能断定未安装，也不要据此建议重装。');
  } else if (status.verdict === 'absent') {
    hints.push('PATH 与已知落点都没有 GitNexus。安装或指向已有安装后再检测。');
  }
  // The "point the managed prefix at the existing install" advice travels as the command
  // itself (`install.linkCommand`), which both renderers print in their own block. It used to
  // travel as a hint as well, so the card showed the same sentence twice — once as the
  // copyable command and once as a bullet repeating it.
  const linkCommand =
    !installed && status.packageRoot !== null ? linkCommandFor(prefix, status.packageRoot, platform) : null;
  if (installed && installedVersion === null) {
    hints.push('托管目录存在但读不到 package.json —— 之前的面板安装可能中途失败（1.6.12 需要本地编译语法包）。');
  }
  if (index !== null && !index.usable) {
    hints.push(
      index.reason === null
        ? `索引状态为 ${index.state}，上游不允许在此时写入；先运行 gitnexus analyze --force 或修复归属。`
        : `索引不可用：${index.reason}`,
    );
  }
  // With the command block on screen there is no "everything is fine" line to add: the
  // block itself is the one thing left to do.
  if (hints.length === 0 && linkCommand === null) hints.push('没有发现需要处理的问题。');

  return {
    plugin: readPluginManifest(options.moduleUrl),
    runtime: {
      node: process.versions.node,
      platform,
      pathPresent: pathValue.trim() !== '',
      pathEntries: pathEntries.length,
      home,
      fallbackPrefixes: fallbackLocations({
        env,
        platform,
        ...(home === null ? {} : { home }),
        moduleUrl: options.moduleUrl,
      }).prefixes.length,
    },
    toolchain: {
      verdict: status.verdict,
      packageRoot: status.packageRoot,
      packageVersion: status.packageVersion,
      cli,
    },
    install: {
      prefix,
      present: installed,
      version: installedVersion,
      linkCommand,
    },
    index,
    hints,
  };
}

/** One readable block for a CLI run, a chat answer or a copied support bundle. */
export function formatDiagnostics(report: DoctorReport): string {
  const lines: string[] = [];
  lines.push(`GitNexus doctor · ${report.plugin.name} ${report.plugin.version}`);
  lines.push(
    `  运行环境  node ${report.runtime.node} · ${report.runtime.platform} · ` +
      `PATH ${report.runtime.pathPresent ? `${report.runtime.pathEntries} 个目录` : '缺失（0 个目录）'}` +
      ` · HOME ${report.runtime.home ?? '未知'}`,
  );
  const cli = report.toolchain.cli.present
    ? `${report.toolchain.cli.path}（${report.toolchain.cli.source}）`
    : `未找到（探测 ${report.toolchain.cli.probedDirs ?? 0} 个 PATH 目录）`;
  lines.push(
    `  工具链    ${report.toolchain.verdict} · 库 ${report.toolchain.packageRoot ?? '无'}` +
      ` · ${report.toolchain.packageVersion ?? '版本未知'} · CLI ${cli}`,
  );
  lines.push(
    `  托管安装  ${report.install.present ? `已安装 ${report.install.version ?? '（版本未知）'}` : '未安装'}` +
      ` · 目标 ${report.install.prefix}`,
  );
  if (report.index !== null) {
    lines.push(
      `  索引      ${report.index.state} · ${report.index.usable ? '可写' : '不可写'}` +
        ` · ${report.index.manifest ?? '无 manifest'} · ${report.index.repo}`,
    );
  } else {
    lines.push('  索引      未指定仓库');
  }
  if (report.install.linkCommand !== null) {
    lines.push(`  指向已有安装  ${report.install.linkCommand}`);
  }
  for (const hint of report.hints) lines.push(`  ! ${hint}`);
  return lines.join('\n');
}

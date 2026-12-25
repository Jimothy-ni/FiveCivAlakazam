#!/usr/bin/env node
/**
 * Self-healing dependency check.
 *
 * Runs automatically before `dev`, `build`, `start` and `package` (see the
 * `pre*` scripts in package.json) so that a freshly-downloaded copy of the
 * project just works — the user never has to know about `npm install` or the
 * fact that Electron downloads a separate platform binary on top of its npm
 * package. A missing binary is exactly what makes electron-vite fail with the
 * confusing `Error: Electron uninstall`.
 *
 * It is a no-op once everything is present, so it adds no meaningful cost to
 * normal runs or to CI (where `npm ci` has already installed everything).
 */
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calledDirectly } from './called-directly.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

/**
 * The install command for a project folder: `npm ci` when a lockfile exists,
 * so setup installs exactly the locked versions and never rewrites
 * package-lock.json during a build or in CI; `npm install` only without one.
 */
export function installCommand(dir) {
  return existsSync(join(dir, 'package-lock.json')) ? 'npm ci' : 'npm install';
}

/** Whether Node version `have` ("22.18.0", or a nightly's "24.0.0-nightly2025") is `least` ("22.18") or newer. */
export function nodeIsAtLeast(have, least) {
  const [a, b] = [have, least].map((v) => v.split('.').map((n) => parseInt(n, 10)));
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}

/**
 * Whether every package package.json names is installed, in the version the lockfile holds: an update of the project may
 * add one or move one on, and an interrupted install leaves some out.
 */
export function dependenciesInstalled(dir) {
  const read = (...path) => {
    try {
      return JSON.parse(readFileSync(join(dir, ...path), 'utf8'));
    } catch {
      return undefined;
    }
  };
  const { dependencies = {}, devDependencies = {} } = read('package.json') ?? {};
  const locked = read('package-lock.json')?.packages ?? {};
  return Object.keys({ ...dependencies, ...devDependencies }).every((name) => {
    const installed = read('node_modules', name, 'package.json');
    const wanted = locked[`node_modules/${name}`]?.version;
    return installed !== undefined && (wanted === undefined || installed.version === wanted);
  });
}

/** What is wrong with the project's package-lock.json, in words; null when it is good, or when there is none. */
export function lockfileProblem(dir) {
  const file = join(dir, 'package-lock.json');
  if (!existsSync(file)) return null;
  try {
    if (JSON.parse(readFileSync(file, 'utf8')).packages?.['']) return null;
  } catch {
    // Not whole, or not JSON.
  }
  return (
    'package-lock.json is damaged, so setup cannot tell which versions this project needs. ' +
    'Put it back (`git restore package-lock.json`, or the file from a fresh download) and try again.'
  );
}

/** What to do when Electron's own download fails. */
const DOWNLOAD = 'Check your network or proxy (ELECTRON_MIRROR / HTTPS_PROXY may help), then run `npm run setup` again.';

const nodeModules = join(root, 'node_modules');
const electronPkg = join(nodeModules, 'electron');

// Run only when executed (`node scripts/ensure-deps.mjs`), not when a test imports installCommand.
if (calledDirectly(import.meta.url)) main();

function main() {
  /** Run a step; one that fails has said why itself, above, so only what to do is added. */
  function run(shown, start, advice) {
    console.log(`[setup] ${shown}`);
    try {
      start({ cwd: root, stdio: 'inherit' });
    } catch {
      console.error(`[setup] “${shown}” failed; the lines above say why. ${advice}`);
      process.exit(1);
    }
  }
  // npm is a script of the shell on Windows, so it needs one.
  const npm = (cmd, advice) => run(cmd, (options) => execSync(cmd, options), advice);

  // 1. Node version check, against the one place that says it: "engines" in package.json.
  const least = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).engines.node.replace('>=', '');
  if (!nodeIsAtLeast(process.versions.node, least)) {
    console.error(
      `[setup] Node ${process.versions.node} detected. FiveCivAlakazam needs Node ${least} or newer. ` +
        'Install a current Node release (https://nodejs.org) and try again.',
    );
    process.exit(1);
  }

  // 2. Is the list of versions whole? With a damaged one nothing below could be trusted.
  const damaged = lockfileProblem(root);
  if (damaged) {
    console.error(`[setup] ${damaged}`);
    process.exit(1);
  }

  // 3. Are the npm dependencies installed, and the ones this version needs?
  if (!dependenciesInstalled(root)) {
    console.log('[setup] Dependencies are missing or out of date — installing them now…');
    npm(installCommand(root), 'Check your internet connection and the free room on the disk, then run `npm run setup` again.');
  }

  // 4. Is the Electron *binary* present and built for *this* platform? `npm
  //    install` can leave the electron package on disk without its downloaded
  //    binary (offline/blocked postinstall, an interrupted install) — the root
  //    cause of `Error: Electron uninstall` from electron-vite. A node_modules
  //    copied from another OS is just as broken: path.txt and dist/ are present
  //    but name the wrong platform's executable, so re-running install is needed.
  function expectedElectronExecutable() {
    switch (process.platform) {
      case 'win32':
        return 'electron.exe';
      default:
        return 'electron';
    }
  }

  function electronBinaryInstalled() {
    const pathTxt = join(electronPkg, 'path.txt');
    if (!existsSync(pathTxt)) return false;
    // path.txt holds the executable path (relative to dist/) that Electron's
    // own installer wrote for the platform it ran on. If it doesn't match this
    // platform's expected name, the package came from a different OS.
    const executable = readFileSync(pathTxt, 'utf8').trim();
    if (executable !== expectedElectronExecutable()) return false;
    return existsSync(join(electronPkg, 'dist', executable));
  }

  if (!electronBinaryInstalled()) {
    console.log('[setup] Electron is installed but its binary is missing — downloading it now…');
    const installScript = join(electronPkg, 'install.js');
    if (existsSync(installScript)) {
      run('node node_modules/electron/install.js', (options) => execFileSync(process.execPath, [installScript], options), DOWNLOAD);
    } else {
      npm('npm rebuild electron', DOWNLOAD);
    }
    if (!electronBinaryInstalled()) {
      console.error(`[setup] Could not download the Electron binary. ${DOWNLOAD}`);
      process.exit(1);
    }
  }

  console.log('[setup] Dependencies ready.');
}

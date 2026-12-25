/** The scripts a person runs from a copy of the source: started through a linked folder, and a setup whose download fails. */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const root = resolve(__dirname, '..');
let base = '';
beforeEach(() => void (base = mkdtempSync(join(realpathSync(tmpdir()), '5cam setup $HOME `x` '))));
afterEach(() => rmSync(base, { recursive: true, force: true }));

/** A copy of the project with nothing but what setup reads; its npm is one that fails. */
function copy(installed: boolean) {
  const [dir, bin] = [join(base, 'app'), join(base, 'bin')];
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  mkdirSync(bin);
  for (const name of ['ensure-deps.mjs', 'called-directly.mjs']) copyFileSync(join(root, 'scripts', name), join(dir, 'scripts', name));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ engines: { node: '>=1' }, dependencies: { electron: '1.0.0' } }));
  if (process.platform === 'win32') writeFileSync(join(bin, 'npm.cmd'), '@echo npm ERR! no network 1>&2\r\n@exit /b 1\r\n');
  else {
    writeFileSync(join(bin, 'npm'), '#!/bin/sh\necho "npm ERR! no network" >&2\nexit 1\n');
    chmodSync(join(bin, 'npm'), 0o755);
  }
  if (installed) {
    mkdirSync(join(dir, 'node_modules', 'electron'), { recursive: true });
    writeFileSync(join(dir, 'node_modules', 'electron', 'package.json'), '{"version":"1.0.0"}');
  }
  const run = (from = dir) => {
    const r = spawnSync(process.execPath, [join(from, 'scripts', 'ensure-deps.mjs')], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` } });
    return { status: r.status, out: r.stdout, err: r.stderr };
  };
  return { dir, run };
}

describe('setup', () => {
  it('that npm cannot finish says what to do, in one line after npm’s own', () => {
    const { status, err } = copy(false).run();
    expect(status).toBe(1);
    expect(err.trim().split(/ *\r?\n/)).toEqual(['npm ERR! no network', expect.stringMatching(/^\[setup\] “npm install” failed; the lines above say why\. .*npm run setup/)]);
  });

  it('whose download of Electron fails says so too, and runs it in a folder whose name a shell would read as its own', () => {
    const { dir, run } = copy(true);
    const electron = join(dir, 'node_modules', 'electron');
    writeFileSync(join(electron, 'install.js'), 'console.error("no network"); process.exit(1);');
    const failed = run();
    expect(failed.status).toBe(1);
    expect(failed.err.trim().split(/\r?\n/)).toEqual(['no network', expect.stringMatching(/failed; the lines above say why\. Check your network or proxy/)]);
    const name = process.platform === 'win32' ? 'electron.exe' : 'electron';
    writeFileSync(
      join(electron, 'install.js'),
      `const { mkdirSync, writeFileSync } = require('node:fs'), { dirname, join } = require('node:path'); const exe = join(__dirname, 'dist', ${JSON.stringify(name)}); mkdirSync(dirname(exe), { recursive: true }); writeFileSync(exe, ''); writeFileSync(join(__dirname, 'path.txt'), ${JSON.stringify(name)});`
    );
    expect(run()).toMatchObject({ status: 0, err: '' });
  });

  it('runs when it is started through a linked folder', () => {
    const { dir, run } = copy(false);
    symlinkSync(dir, join(base, 'link'), 'junction');
    expect(run(join(base, 'link'))).toMatchObject({ status: 1, out: expect.stringContaining('installing them now') });
  });
});

it('every script that is also imported asks the one way whether it was started itself', () => {
  symlinkSync(root, join(base, 'link'), 'junction');
  const r = spawnSync(process.execPath, [join(base, 'link', 'tools/named-files.mjs'), base], { encoding: 'utf8' });
  expect(r.stdout).toMatch(/names of files that are not there/);
  const scripts = ['scripts', 'tools', 'private'].filter((d) => existsSync(join(root, d))).flatMap((d) => readdirSync(join(root, d)).filter((n) => n.endsWith('.mjs')).map((n) => join(root, d, n)));
  expect(scripts.filter((path) => readFileSync(path, 'utf8').includes('process.argv[1]'))).toEqual([join(root, 'scripts', 'called-directly.mjs')]);
});

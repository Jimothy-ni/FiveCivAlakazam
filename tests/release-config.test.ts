/**
 * The packages' set-up, read, not run: what they hold, and that the main process
 * loads later only what it does not already hold. Whether a built app installs and
 * starts is for a person to check on Windows.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { repoPath } from './support/repoPath';

const ROOT = join(__dirname, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');
const builder = read('electron-builder.yml');
describe('the packages', () => {
  const pkg = JSON.parse(read('package.json')) as { main: string; version: string; dependencies: Record<string, string> };
  it('hold the built app, the package file that names its version and start, and the licence', () => {
    expect(/^files:\n((?: {2}- .*\n)+)/m.exec(builder)![1]).toBe('  - out/**\n  - package.json\n  - LICENSE\n');
    expect(/^extraResources:\n((?: {2}- .*\n)+)/m.exec(builder)![1]).toBe('  - LICENSE\n  - THIRD-PARTY-NOTICES.txt\n');
    expect(pkg.main).toMatch(/^out\//);
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+/);
  });
  it('carry the version the start page shows, in the file names and in Windows', () => {
    const shown = pkg.version.replace('-', '.');
    expect(/^buildVersion: (.*)$/m.exec(builder)![1]).toBe(shown);
    const names = [...builder.matchAll(/artifactName: (.*)/g)].map((m) => m[1]!);
    expect(names).toHaveLength(3);
    for (const name of names) expect(name.startsWith(`\${productName}-${shown}-`), name).toBe(true);
  });
  it('leave out elevate.exe: nothing in 5CAM or its setup runs it', () => {
    expect(/^nsis:\n((?: {2}.*\n)+)/m.exec(builder)![1]).toMatch(/^ {2}packElevateHelper: false$/m);
    expect(pkg.dependencies).not.toHaveProperty('electron-updater');
  });
  it('give the Windows installer and the portable app a file name each', () => {
    const names = [...builder.matchAll(/^\s+artifactName: (.+)$/gm)].map((m) => m[1]);
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
    for (const name of names) expect(name).toContain('${os}-${arch}');
  });
});

it('the main process loads later only modules it does not already hold', () => {
  const file = (from: string, spec: string) => {
    const base = join(dirname(from), spec);
    return [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), base].find((f) => /\.tsx?$/.test(f) && existsSync(f));
  };
  const held = new Set<string>();
  const later: { from: string; spec: string }[] = [];
  const visit = (path: string) => {
    if (held.has(path)) return;
    held.add(path);
    const source = readFileSync(path, 'utf8');
    for (const m of source.matchAll(/^(?:import|export)\s(?!type\b)[^;]*?from\s+'(\.[^']+)'/gm)) {
      const next = file(path, m[1]!);
      if (next) visit(next);
    }
    for (const m of source.matchAll(/await import\('(\.[^']+)'\)/g)) later.push({ from: path, spec: m[1]! });
  };
  visit(join(ROOT, 'src/main/index.ts'));
  expect(held.size).toBeGreaterThan(100);
  expect(later.filter(({ from, spec }) => held.has(file(from, spec)!)).map(({ from, spec }) => `${repoPath(from)} → ${spec}`)).toEqual([]);
});

describe('the app’s icon', () => {
  it('is there for every system, in the sizes each asks for', () => {
    const ico = readFileSync(join(ROOT, 'build/icon.ico'));
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i] || 256);
    expect(sizes).toEqual([16, 24, 32, 48, 64, 128, 256]);
    expect(builder).toMatch(/buildResources: build/);
    // Linux gets a file for each size, so its small ones are the drawings made for them.
    expect(/^linux:\n((?: {2}.*\n)+)/m.exec(builder)![1]).toMatch(/^ {2}icon: icons$/m);
    const files = readdirSync(join(ROOT, 'build/icons')).sort((a, b) => parseInt(a) - parseInt(b));
    expect(files).toEqual([16, 24, 32, 48, 64, 128, 256, 512].map((n) => `${n}.png`));
    for (const [i, name] of files.entries()) {
      const bytes = readFileSync(join(ROOT, 'build/icons', name));
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], name).toEqual([parseInt(name), parseInt(name)]);
      // The same picture as in the Windows file.
      const at = 6 + 16 * i;
      if (i < sizes.length) expect(ico.subarray(ico.readUInt32LE(at + 12), ico.readUInt32LE(at + 12) + ico.readUInt32LE(at + 8)).equals(bytes), name).toBe(true);
    }
  });

  it('packs no files for an updater the app does not have, and names the Linux window for its menu entry', () => {
    expect(builder).toMatch(/^publish: null$/m);
    expect(JSON.parse(read('package.json')).desktopName).toBe('fivecivalakazam.desktop');
  });
});

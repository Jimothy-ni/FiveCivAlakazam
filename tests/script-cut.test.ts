/**
 * A map script that opens a part it never closes is cut short or broken: told from when it is added, each time the
 * project opens, and at export, once. What some earlier builds kept of a script's end is dropped as the project opens.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMod } from '../src/core/build';
import { newProject } from '../src/core/factory';
import { newMapPack } from '../src/core/mapPacks';
import { loadProject } from '../src/core/migrate';
import { readFromSource } from '../src/core/packFiles';
import { planPack } from '../src/core/packPlan';
import type { ModProject } from '../src/core/types';
import { fillMapInfo } from '../src/main/projectFiles';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const part = (name: string) => `function ${name}()\n  print("${name}")\nend\n\n`;
const GOOD = `function GetMapScriptInfo()\n  return { Name = "Banks" }\nend\n\n${part('GeneratePlotTypes')}${part('AddFeatures')}`;
const OPEN = GOOD.slice(0, GOOD.indexOf('function AddFeatures') + 25);

/** A project with the script added, as Maps and media adds it. */
function added(text: string): ModProject {
  const p = newProject('Rivers', 'A');
  p.assets.push({ id: 'banks', fileName: 'banks.pack', originalName: 'Banks.lua', width: 0, height: 0 });
  p.pack = { files: [{ purpose: 'map', map: { ...newMapPack('Banks.lua'), name: 'Banks' }, name: 'Banks.lua', sourceAssetId: 'banks', target: '', ...readFromSource('Banks.lua', text) }] };
  return p;
}
/** The project as it opens with the file holding `text`. */
async function opened(p: unknown, text: string): Promise<ModProject> {
  const dir = mkdtempSync(join(tmpdir(), 'script-cut-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'banks.pack'), text);
  const project = loadProject(JSON.parse(JSON.stringify(p)));
  await fillMapInfo(dir, project);
  return project;
}
const never = (messages: string[]) => messages.filter((m) => /opens a part it never closes/.test(m));
const said = (p: ModProject) => never(planPack(p).issues.map((i) => i.message));
const exported = (p: ModProject, text: string) => buildMod(p, () => Buffer.from(text)).warnings.filter((w) => w.field === 'file:Banks.lua').map((w) => w.message);

describe('a script plainly cut', () => {
  it('is told once in Health and once at the export, and nothing is said of a good one', () => {
    expect(said(added(OPEN))).toHaveLength(1);
    expect(exported(added(OPEN), OPEN)).toEqual([expect.stringMatching(/opens a part it never closes/)]);
    expect(planPack(added(GOOD)).issues).toEqual([]);
    expect(exported(added(GOOD), GOOD)).toEqual([]);
  });

  it('cut while the project is open is found at the export; while it was closed, as it opens; a good copy ends it', async () => {
    expect(exported(added(GOOD), OPEN)).toEqual([expect.stringMatching(/opens a part it never closes.*The mod was made with the file as it is\./)]);
    const cut = await opened(added(GOOD), OPEN);
    expect(said(cut)).toHaveLength(1);
    // Saved and opened again, still.
    expect(said(await opened(cut, OPEN))).toHaveLength(1);
    expect(planPack(await opened(cut, GOOD)).issues).toEqual([]);
    expect(exported(cut, GOOD).filter((m) => /no longer the script/.test(m))).toEqual([]);
  });

  it('a shorter script with another end is a change like any other', async () => {
    const shorter = GOOD.slice(0, GOOD.indexOf('function AddFeatures'));
    expect(planPack(await opened(added(GOOD), shorter)).issues).toEqual([]);
    expect(exported(added(GOOD), shorter)).toEqual([]);
  });
});

it('a project of an earlier build opens without what it kept of the script’s end', async () => {
  for (const script of [{ length: 90, lines: 9, end: '0a1b2c3d', asked: { length: 20, lines: 2, end: '11223344' } }, 'x', null]) {
    const p = JSON.parse(JSON.stringify(added(GOOD)));
    p.assets[0].script = script;
    const project = await opened(p, GOOD);
    expect(project.assets[0]).not.toHaveProperty('script');
    expect(planPack(project).issues).toEqual([]);
  }
});

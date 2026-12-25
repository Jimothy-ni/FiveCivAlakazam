/**
 * A name too long for the files made from it is said at its own name box, before an export, with how much to take off:
 * for every kind of new item and every kind of change, on the paths the export really writes.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeProject } from '../src/core/analyze';
import { newBuilding, newCivilization, newProject, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import type { ModProject, ValidationIssue } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { runExport } from '../src/main/exportRun';
import { everyChangeAreaProject, everyKindProject } from './support/coverageProjects';

let base = '';
beforeEach(async () => void (base = await mkdtemp(join(tmpdir(), '5cam-names-'))));
afterEach(() => rm(base, { recursive: true, force: true }));

const sentence = 'A hall where the bakers of the whole city meet each morning to share their bread '.repeat(5);
const LONG = sentence.slice(0, 300).trim();
const tooLong = (p: ModProject): ValidationIssue[] => validateProject(p).filter((i) => i.severity === 'error' && /too long/.test(i.message));
const paths = (p: ModProject) => {
  const g = generateMod(p);
  return [...g.files.map((f) => f.path), ...g.iconJobs.flatMap((j) => j.sizes.map((s) => `Art/${j.fileBase}_${s}.dds`)), ...g.imageJobs.map((j) => `Art/${j.fileName}`), ...g.audioJobs.map((j) => j.path)];
};
const longestPart = (p: ModProject) => Math.max(...paths(p).flatMap((x) => x.split('/')).map((x) => Buffer.byteLength(x)));

describe('a name too long for a file', () => {
  it.each([['new item', everyKindProject()], ['change', everyChangeAreaProject()]] as const)('every kind of %s: an error at its name, gone once shortened as it says', (_what, all) => {
    let named = 0;
    for (const c of all.components) {
      const p = { ...all, components: all.components.map((x) => (x.id === c.id ? { ...x, name: LONG, dbName: undefined } : x)) } as ModProject;
      const written = longestPart(p);
      const said = tooLong(p).filter((i) => i.componentId === c.id);
      // Whatever would not fit on a disk is said, and nothing else is.
      expect(said.length > 0, `${c.area}: longest name ${written}`).toBe(written > 255);
      if (!said.length) continue;
      named++;
      expect(said[0]!.field).toBe('name');
      const cut = Number(/by about (\d+) letters?\./.exec(said[0]!.message)![1]);
      const shorter = { ...p, components: p.components.map((x) => (x.id === c.id ? { ...x, name: LONG.slice(0, LONG.length - cut - 2) } : x)) } as ModProject;
      expect(tooLong(shorter).filter((i) => i.componentId === c.id), c.area).toEqual([]);
      expect(longestPart(shorter)).toBeLessThanOrEqual(255);
    }
    expect(named).toBeGreaterThan(20);
  }, 300_000);

  it('a leader’s and an ability’s name are said at their own boxes', () => {
    const p = newProject('M', 'T');
    const civ = newCivilization('Avalon');
    civ.ext.leader.name = LONG;
    p.components.push(civ);
    const written = longestPart(p);
    expect(tooLong(p).map((i) => i.field)).toEqual(written > 255 ? ['ext.leader.name'] : []);
  });

  it('a name fixed at an earlier export says what does help', () => {
    const p = newProject('M', 'T');
    p.components.push({ ...newUnit('Baker'), dbName: 'B'.repeat(300) });
    expect(tooLong(p)[0]!.message).toMatch(/Use Duplicate, give the copy a shorter name/);
  });

  it('an export asked for all the same says to shorten it, not that an earlier export fixed it', async () => {
    const p = newProject('My Mod', 'T');
    p.components.push(newBuilding(LONG));
    await expect(runExport({ session: { wrote: () => undefined }, remembered: () => base, pick: async () => null, remember: () => undefined }, join(base, 'p'), p, 'local-test')).rejects.toThrow(/Shorten the name by about \d+ letters/);
  });

  it('the longest name it allows is written, by a real export', async () => {
    const p = newProject('My Mod', 'T');
    p.components.push(newBuilding('B'.repeat(300)));
    const cut = Number(/by about (\d+)/.exec(tooLong(p)[0]!.message)![1]);
    p.components[0]!.name = 'B'.repeat(300 - cut);
    expect(tooLong(p)).toEqual([]);
    const done = await runExport({ session: { wrote: () => undefined }, remembered: () => base, pick: async () => null, remember: () => undefined }, join(base, 'p'), p, 'local-test');
    expect(done).toHaveProperty('modDir');
    p.components[0]!.name += 'B';
    expect(tooLong(p)).toHaveLength(1);
  });

  it('a whole page pasted into the box is said too: nothing that checks a project stops', () => {
    const p = newProject('M', 'T');
    p.components.push(newBuilding('a-'.repeat(25_000)));
    expect(() => analyzeProject(p)).not.toThrow();
    const [said] = tooLong(p);
    expect(said!.message.length).toBeLessThan(300);
  });
});

describe('a path too long for the game on Windows', () => {
  const warned = (p: ModProject) => validateProject(p).filter((i) => /may not read one over 259/.test(i.message));
  it('is said at the item whose name makes it so, or at the mod’s name when that is the longer', () => {
    const p = newProject('My Mod', 'T');
    p.components.push(newBuilding('B'.repeat(150)), newBuilding('Bakery'));
    expect(warned(p)).toMatchObject([{ severity: 'warning', componentId: p.components[0]!.id, field: 'name' }]);
    const q = newProject('M'.repeat(150), 'T');
    q.components.push(newBuilding('Bakery'));
    expect(warned(q)).toMatchObject([{ severity: 'warning', componentId: null, field: 'name' }]);
    expect(warned(newProject('My Mod', 'T'))).toEqual([]);
  });
});

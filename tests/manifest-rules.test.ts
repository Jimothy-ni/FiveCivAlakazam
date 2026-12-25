/**
 * What the .modinfo ends up saying, checked as it is written: the ranges a blank box stands for, the packages it
 * requires after every choice is merged, its ids, its game modes and the audit file's list of what it makes.
 */
import { describe, expect, it } from 'vitest';
import { buildMod } from '../src/core/build';
import { buildAuditManifest } from '../src/core/manifest';
import { newCivilization, newOtherModList, newProject, newUnit } from '../src/core/factory';
import { learnOtherMod, ownSpelling } from '../src/core/otherMods';
import { DLC_PACKAGES } from '../src/core/schema/packages';
import type { ModProject, ModProperties, ModRelationship } from '../src/core/types';
import { validateProject } from '../src/core/validate';

const A = 'A1B2C3D4-1234-4567-89AB-1234567890AB';
const BNW = DLC_PACKAGES.find((p) => p.id === 'braveNewWorld')!.guid;
const needs = (more: Partial<ModRelationship> = {}): ModRelationship => ({ relation: 'dependency', target: 'mod', id: A, title: 'Provider', ...more });

function project(rules: ModRelationship[] = [], over: Partial<ModProperties> = {}): ModProject {
  const p = newProject('Rules', 'T');
  p.components.push(newUnit('Tiger'));
  Object.assign(p.properties, { modRelationships: rules, ...over });
  return p;
}
const noArt = () => Buffer.alloc(0);
const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error');
const modinfo = (p: ModProject) => buildMod(p, noArt).files.find((f) => f.path.endsWith('.modinfo'))!.content as string;

describe('version ranges', () => {
  it('refuses a lowest version above the highest a blank box stands for, and says which number that is', () => {
    const [issue] = errors(project([needs({ minVersion: 1000 })]));
    expect(issue).toMatchObject({ field: 'modRelationships' });
    expect(issue!.message).toMatch(/999/);
    expect(issue!.message).toMatch(/1000 or more/);
    expect(errors(project([needs({ minVersion: 999 })]))).toEqual([]);
    expect(errors(project([needs({ minVersion: 1000, maxVersion: 1000 })]))).toEqual([]);
  });

  it('checks the range of a download, and of a rule loaded from a saved file, the same way', () => {
    expect(errors(project([needs({ target: 'dlc', minVersion: 1000 })]))).toHaveLength(1);
    expect(errors(project([{ relation: 'dependency', target: 'dlc', id: BNW, minVersion: 1000 }]))).toHaveLength(1);
  });

  it('takes the highest version the game can hold, not its successor nor a number written with an exponent', () => {
    const top = 2147483647;
    const ok = project([needs({ minVersion: top, maxVersion: top })], { version: top });
    expect(errors(ok)).toEqual([]);
    expect(modinfo(ok)).toContain(`version="${top}"`);
    for (const version of [top + 1, 1e21]) {
      expect(errors(project([], { version })).map((i) => i.field)).toEqual(['version']);
      expect(errors(project([needs({ maxVersion: version })])).map((i) => i.field)).toEqual(['modRelationships']);
      expect(errors(project([needs({ minVersion: version, maxVersion: version })])).length).toBeGreaterThan(0);
    }
    expect(errors(project([], { version: 1e21 }))[0]!.message).toMatch(/2147483647/);
  });

  it('refuses two required ranges no version fits, in any spelling of the id, and allows ranges that overlap', () => {
    const clash = errors(project([needs({ minVersion: 1, maxVersion: 2 }), needs({ id: `{${A.toLowerCase()}}`, minVersion: 3, maxVersion: 5 })]));
    expect(clash).toHaveLength(1);
    expect(clash[0]!.message).toMatch(/Provider.*no version/s);
    // Three rules, each pair of which overlaps with the first only.
    expect(errors(project([needs({ minVersion: 1, maxVersion: 9 }), needs({ maxVersion: 2 }), needs({ minVersion: 8 })]))).toHaveLength(1);
    expect(errors(project([needs({ minVersion: 1, maxVersion: 3 }), needs({ minVersion: 3, maxVersion: 5 })]))).toEqual([]);
    // Only loading after it, or refusing it, asks for no version.
    expect(errors(project([needs({ relation: 'reference', maxVersion: 2 }), needs({ relation: 'reference', minVersion: 3 })]))).toEqual([]);
  });

  it('writes the versions every rule about a required pack allows, not the first rule’s alone', () => {
    const p = project([
      { relation: 'dependency', target: 'dlc', id: BNW, minVersion: 1, maxVersion: 4 },
      { relation: 'dependency', target: 'dlc', id: BNW, minVersion: 3, maxVersion: 9 },
    ]);
    expect(errors(p)).toEqual([]);
    expect(modinfo(p)).toContain(`<Dlc id="${BNW}" minversion="3" maxversion="4" />`);
  });
});

describe('ids', () => {
  it('takes braces around an id as a pair or not at all', () => {
    const bare = newProject('X', 'T').properties.guid;
    expect(errors(project([], { guid: `{${bare}}` }))).toEqual([]);
    expect(errors(project([needs({ id: `{${A}}` })]))).toEqual([]);
    for (const half of [(x: string) => `{${x}`, (x: string) => `${x}}`]) {
      expect(errors(project([], { guid: half(bare) })).map((i) => i.field)).toEqual(['guid']);
      const [rule] = errors(project([needs({ id: half(A) })]));
      expect(rule?.message).toMatch(/\{ or a \}/);
    }
  });

  it('takes a pair of braces off an id read from a mod, and leaves a lone one to be reported', () => {
    expect(ownSpelling(` {${A}} `)).toBe(A);
    expect(ownSpelling(`{${A}`)).toBe(`{${A}`);
    expect(ownSpelling(`${A}}`)).toBe(`${A}}`);
  });

  it('sees a mod naming itself whatever the spaces and case around its own id', () => {
    const p = project();
    const id = p.properties.guid;
    p.properties.guid = `  ${id.toLowerCase()} `;
    p.properties.modRelationships = [needs({ id })];
    expect(errors(p).map((i) => i.message).join()).toMatch(/cannot need itself/);
  });
});

describe('what it requires and forbids', () => {
  const block: ModRelationship = { relation: 'block', target: 'dlc', id: BNW };

  it('refuses a block of a pack the mod requires: always, because something needs it, or by a rule', () => {
    const [issue, ...rest] = errors(project([block]));
    expect(rest).toEqual([]);
    expect(issue!.message).toMatch(/Brave New World/);
    expect(errors(project([block], { packages: {} }))).toHaveLength(1);
    expect(errors(project([{ ...block, id: ` {${BNW.toLowerCase()}} ` }]))).toHaveLength(1);
    // A pack only an item asks for: the Netherlands-like case, here Polynesia's civilization look.
    const poly = DLC_PACKAGES.find((x) => x.id === 'polynesia')!;
    const p = project([{ relation: 'block', target: 'dlc', id: poly.guid }]);
    expect(errors(p)).toEqual([]);
    const civ = newCivilization('Reef');
    civ.ext.borrowArtFromCiv = 'CIVILIZATION_POLYNESIA';
    p.components.push(civ);
    expect(errors(p).filter((i) => i.field === 'modRelationships').map((i) => i.message).join()).toMatch(/Polynesia/);
  });

  it('says it once when a rule both requires and forbids it', () => {
    expect(errors(project([block, { relation: 'dependency', target: 'dlc', id: BNW }])).filter((i) => i.field === 'modRelationships')).toHaveLength(1);
  });

  it('allows the block once the pack is not required', () => {
    expect(errors(project([block], { packages: { braveNewWorld: 'dontRequire' } }))).toEqual([]);
  });
});

describe('game modes', () => {
  const off = { supportsSinglePlayer: false, supportsMultiplayer: false, supportsHotSeat: false };

  it('refuses a mod with no game mode ticked, and takes any one', () => {
    const [issue, ...rest] = errors(project([], off));
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({ field: 'supportsSinglePlayer' });
    expect(issue!.message).toMatch(/Tick Single player/);
    for (const one of ['supportsSinglePlayer', 'supportsMultiplayer', 'supportsHotSeat']) expect(errors(project([], { ...off, [one]: true }))).toEqual([]);
  });

  it('counts the modes a mod with script effects really has', () => {
    const p = project([], { ...off, supportsMultiplayer: true, supportsHotSeat: true });
    const civ = newCivilization('Atlantis');
    civ.ext.gameplayRules = [{ id: 'r1', kind: 'contact', amount: 10 }];
    p.components.push(civ);
    const issue = errors(p).find((i) => i.field === 'supportsSinglePlayer');
    expect(issue?.message).toMatch(/script/);
    p.properties.supportsSinglePlayer = true;
    expect(errors(p).filter((i) => i.field === 'supportsSinglePlayer')).toEqual([]);
  });
});

describe('a mod’s name in a rule', () => {
  it('refuses a character the file would drop, naming the rule', () => {
    const [issue, ...rest] = errors(project([needs({ id: 'B1B2C3D4-1234-4567-89AB-1234567890AB' }), needs({ title: 'Test\u0001Name' })]));
    expect(rest).toEqual([]);
    expect(issue).toMatchObject({ field: 'modRelationships', row: 1 });
    expect(issue!.message).toMatch(/Rule 2: mod name/);
    expect(errors(project([needs({ title: 'Two\nlines' })]))).toHaveLength(1);
    // A download's name is not written.
    expect(errors(project([needs({ target: 'dlc', title: 'Test\u0001Name' })]))).toEqual([]);
  });
});

describe('the audit file’s list of what a mod makes', () => {
  const learned = learnOtherMod(1, [{ path: 'a.sql', text: 'CREATE TABLE Things (Type TEXT, Bonus INTEGER);' }]);

  it('names no Type for rows of another mod’s list, filled in or not', () => {
    const blank = project();
    blank.components = [newOtherModList('Big')];
    const filled = project([needs({ learned })]);
    const rows = newOtherModList('Big');
    rows.ext = { mod: A, table: 'Things' };
    rows.lists = { Things: { added: [{ Type: 'THING_A', Bonus: 2 }] } };
    filled.components = [rows];
    expect(errors(filled)).toEqual([]);
    for (const p of [blank, filled]) {
      const { manifest } = buildMod(p, noArt);
      expect(manifest.databaseTypesCreated).toEqual([]);
      expect(manifest.components[0]!.databaseType).toBeNull();
    }
    expect(buildMod(filled, noArt).files.some((f) => String(f.content).includes('THING_A'))).toBe(true);
  });

  it('still names every Type a civilization and a unit make', () => {
    const p = project();
    p.components.push(newCivilization('Atlantis'));
    expect(buildAuditManifest(p, [], []).databaseTypesCreated).toEqual(expect.arrayContaining(['UNIT_TIGER', 'UNITCLASS_TIGER', 'CIVILIZATION_ATLANTIS', 'LEADER_NEW_LEADER', 'COLOR_PLAYER_ATLANTIS_BACKGROUND']));
  });
});

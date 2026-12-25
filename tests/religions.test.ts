/**
 * A new religion (Religions). The game's general religion symbol as its small icon
 * in text avoids the city-state screen's error, so a new religion is offered now (docs/reference/game-code/religions-great-works-routes.md Part 1).
 */
import { describe, expect, it } from 'vitest';
import { newCivilization, newProject, newReligion } from '../src/core/factory';
import { COMPONENT_DEFS } from '../src/core/registry';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { loadProject } from '../src/core/migrate';
import { childTableSpec } from '../src/core/schema/childTables';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { RELIGION_FOUNDING_WORDS } from '../src/core/schema/religions';
import { withText, type ModComponent, type ModProject } from '../src/core/types';
import { ownFileName } from '../src/core/ids';

const projectOf = (...cs: ModComponent[]): ModProject => {
  const p = newProject('Faiths', 'T');
  p.components.push(...cs);
  return p;
};
const issues = (p: ModProject, c: ModComponent) => validateProject(p).filter((i) => i.componentId === c.id);

describe('a new religion', () => {
  it('is a kind of its own with no change area', () => {
    expect(COMPONENT_DEFS.religion.label).toBe('Religion');
    expect(TWEAK_TARGETS.some((t) => (t.target as string) === 'religion')).toBe(false);
  });

  it('writes a Religions row after the game’s (no ID: the pantheon keeps 0), the general symbol in text, its white symbol', () => {
    const r = newReligion('Way of the Fens');
    r.texts = withText(r.texts, 'Civilopedia', 'The reeds remember.');
    r.assets = { icon: 'i1' };
    const p = projectOf(r);
    p.assets.push({ id: 'i1', fileName: 'i1.png', originalName: 'i.png', width: 256, height: 256 });
    const g = generateMod(p);
    const xml = g.files.find((f) => f.path === 'XML/Religion_Way_Of_The_Fens.xml')!.content;
    expect(xml).toMatch(/<Type>RELIGION_WAY_OF_THE_FENS<\/Type>/);
    expect(xml).toMatch(/<IconString>\[ICON_RELIGION\]<\/IconString>/);
    expect(xml).not.toMatch(/<ID>/);
    // The sizes of the game's RELIGION_ATLAS_WHITE, made white as the game's symbols are.
    const job = g.iconJobs.find((j) => j.fileBase === ownFileName(p.properties.guid, 'ReligionWay_Of_The_Fens'))!;
    expect(job.sizes.sort((a, b) => a - b)).toEqual([16, 24, 32, 48, 64, 80, 128]);
    expect(job.source.kind).toBe('deriveWhite');
    expect(issues(p, r)).toEqual([]);
    const d = g.explain.find((e) => e.componentId === r.id)!.details.join(' ');
    expect(d).toContain(RELIGION_FOUNDING_WORDS);
    expect(d).toMatch(/general religion symbol, until you import a picture/);
  });

  it('says plainly that it does not raise how many religions are founded', () => {
    expect(RELIGION_FOUNDING_WORDS).toMatch(/does not raise how many can be founded in a game: that is set by the map size \(2 on a Duel map, 5 on a Standard one, 7 on a Huge one\)/);
  });

  it('warns with no symbol; a name the game has (Buddhism, the Pantheon) is refused', () => {
    const r = newReligion('Fen Faith');
    expect(issues(projectOf(r), r).map((i) => `${i.severity}:${i.field}`)).toEqual(['warning:assets.icon']);
    for (const name of ['Buddhism', 'Pantheon']) {
      const b = newReligion(name);
      expect(issues(projectOf(b), b).some((i) => i.severity === 'error' && /base game already uses/.test(i.message)), name).toBe(true);
    }
  });

  it('a civilization may prefer it (its picker offers this mod’s religions)', () => {
    const col = childTableSpec('Civilization_Religions')!.columns[0]!;
    expect(col.ref?.own).toEqual(['religion']);
    const r = newReligion('Fen Faith');
    const civ = newCivilization('Fenland');
    civ.lists = { ...civ.lists, Civilization_Religions: { added: [{ ReligionType: 'RELIGION_FEN_FAITH' }] } };
    expect(issues(projectOf(r, civ), civ).filter((i) => i.field?.startsWith('Civilization_Religions'))).toEqual([]);
  });

  it('an older file holding one is refused (no format change)', () => {
    const old = { ...projectOf(), formatVersion: 9, components: [{ id: 'x', kind: 'religion', name: 'Fen Faith' }] };
    expect(() => loadProject(old as unknown as ModProject)).toThrow(/does not know its kind.*religion/);
  });
});

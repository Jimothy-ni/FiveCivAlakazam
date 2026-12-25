// @vitest-environment jsdom
/**
 * A saved item of the wrong shape: refused at load, or shown so it can be removed.
 * (The clean-up keeping images a `.formatN` copy names is in tests/main-saving-safety.test.ts; the area specs'
 * real columns in tests/area-spec.test.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newEra, newImprovement, newProject, newTweak, newUnit } from '../src/core/factory';
import { loadProject } from '../src/core/migrate';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import type { ModComponent, ModProject } from '../src/core/types';
import { asFormat9 } from './support/format9';
import type { DamagedProjectError } from '../src/core/damagedProject';
import { mountOn } from './support/clonedEditor';
import { click, unmountAll } from './support/renderer';

afterEach(() => unmountAll());

const file10 = (...components: unknown[]) => ({ formatVersion: 10, properties: { name: 'M' }, components, assets: [] });
const plain = (c: ModComponent) => JSON.parse(JSON.stringify(c)) as Record<string, unknown>;
const project = (...components: ModComponent[]): ModProject => {
  const p = newProject('R', 'T');
  p.components.push(...components);
  return p;
};
const issuesOf = (c: ModComponent) => validateProject(project(c)).filter((i) => i.componentId === c.id);

describe('a format-10 file of the wrong shape is refused at load, not crashed on later', () => {
  it('a list whose rows are not rows', () => {
    const u = plain(newUnit('U'));
    for (const edit of [{ added: 5 }, { added: [5, null] }, { removed: { a: 1 } }, { replaced: ['x'] }, { keyNumbers: { A: 'one' } }]) {
      expect(() => loadProject(file10({ ...u, lists: { Unit_FreePromotions: edit } })), JSON.stringify(edit)).toThrow(/its list “.+” cannot be read.*lists\.Unit_FreePromotions/);
    }
  });

  it('a civilization with no leader or unique ability', () => {
    const c = plain(newCivilization('C'));
    const ext = c.ext as Record<string, unknown>;
    expect(() => loadProject(file10({ ...c, ext: { ...ext, leader: undefined } }))).toThrow(/its leader or unique ability cannot be read/);
    expect(() => loadProject(file10({ ...c, ext: { ...ext, ability: undefined } }))).toThrow(/its leader or unique ability cannot be read/);
    expect(() => loadProject(file10({ ...c, ext: undefined }))).toThrow(/its leader or unique ability cannot be read/);
  });

  it('own parts of the wrong type', () => {
    const civ = plain(newCivilization('C'));
    const imp = plain(newImprovement('I'));
    const with_ = (c: Record<string, unknown>, more: Record<string, unknown>) => ({ ...c, ext: { ...(c.ext as object), ...more } });
    expect(() => loadProject(file10(with_(civ, { borrowArtFromCiv: 5 })))).toThrow(/its “Looks like” choice cannot be read/);
    expect(() => loadProject(file10(with_(imp, { builderUnits: [5] })))).toThrow(/builders/);
    expect(() => loadProject(file10(with_(imp, { prereqTech: 5 })))).toThrow(/technology for its build/);
    expect(() => loadProject(file10(with_(imp, { resourceTypes: [{}] })))).toThrow(/resources it is built on/);
    expect(() => loadProject(file10(with_(plain(newUnit('U')), { availability: 'everyone' })))).toThrow(/Who can build it/);
  });

  it('an improvement or era with "no copied effects", which they do not have', () => {
    for (const c of [newImprovement('I'), newEra('E')]) {
      expect(() => loadProject(file10({ ...plain(c), row: { new: c.row.new, noCopiedEffects: true } }))).toThrow(/Start with no copied effects/);
    }
  });

  it('a format-9 file whose upgrade would not open again is refused at once (the upgrade is checked as a format-10 file)', () => {
    const imp = { ...asFormat9(newImprovement('I')), builderUnits: [5] };
    expect(() => loadProject({ formatVersion: 9, properties: { name: 'M' }, components: [imp], assets: [] })).toThrow(/builders/);
  });
});

describe('the refusal says which item and box, and what to do', () => {
  it('names the box in its words, the item, and the next step; the file is left as it is', () => {
    const b = { ...asFormat9(newBuilding('Sun Spire')), helpText: 5 };
    let message = '';
    try {
      loadProject({ formatVersion: 9, properties: { name: 'M' }, components: [asFormat9(newUnit('First')), b], assets: [] });
    } catch (e) {
      message = (e as DamagedProjectError).withNextStep;
    }
    // What is wrong in the box's words, whether the work is safe, what to do; the file's own names apart, at the end.
    const [said, where] = message.split(' (In the file: ');
    expect(said).toMatch(/^This project file is damaged: part 2 of your mod, a building named “Sun Spire”, cannot be opened, because its help text cannot be read\./);
    expect(said).toMatch(/has not changed the file.*another copy of the folder.*open project\.5cam\.json in a text editor/);
    expect(said).not.toMatch(/helpText|corrupt/);
    expect(where).toBe('part 2, helpText: 5 is not text.)');
  });
});

describe('the 9 → 10 upgrade says what it drops', () => {
  it("an era's or a change's hand-typed icon is removed, not kept as an image", () => {
    const changed: string[] = [];
    const p = loadProject(
      { formatVersion: 9, properties: { name: 'M' }, components: [{ ...asFormat9(newEra('E')), iconAssetId: 'img' }, { ...asFormat9(newTweak('T')), iconAssetId: 'img' }], assets: [] },
      [],
      changed
    );
    expect(p.components.map((c) => c.assets)).toEqual([{}, {}]);
    expect(changed).toEqual([expect.stringMatching(/“E”: settings 5CAM never read \(iconAssetId\)/), expect.stringMatching(/“T”: settings 5CAM never read \(iconAssetId\)/)]);
  });

  it("extra keys of a civilization’s ability are named in the note", () => {
    const changed: string[] = [];
    const civ = asFormat9(newCivilization('C'));
    loadProject({ formatVersion: 9, properties: { name: 'M' }, components: [{ ...civ, trait: { ...(civ.trait as object), iconAssetId: 'x', foo: 1 } }], assets: [] }, [], changed);
    expect(changed).toEqual([expect.stringMatching(/never read \(trait\.iconAssetId, trait\.foo\)/)]);
  });
});

describe('validation', () => {
  it('an image at a place the area has none, and words for a text it has none, are warned about with a field', () => {
    const u = newUnit('U');
    u.assets = { ...u.assets, dawnOfMan: 'img' };
    u.texts = { ...u.texts, Quote: 'No quote here' };
    const w = issuesOf(u).filter((i) => /does not have|has no place for/.test(i.message));
    expect(w.map((i) => i.field).sort()).toEqual(['assets.dawnOfMan', 'texts.Quote']);
    const t = newTweak('T');
    t.texts = { Nope: 'x' };
    expect(issuesOf(t).find((i) => /does not have here/.test(i.message))?.field).toBe('texts.Nope');
  });

  it("a unit's or an improvement's unknown \"who can build it\" is an error, as a building's is", () => {
    for (const c of [newUnit('U'), newImprovement('I')]) {
      (c.ext as { availability: unknown }).availability = { mode: 'galactic' };
      expect(issuesOf(c).some((i) => i.severity === 'error' && i.field === 'ext.availability')).toBe(true);
    }
  });

  it('generation is safe before validation: an item it cannot write is an error, not a crash', () => {
    const imp = newImprovement('I');
    (imp.ext as { builderUnits: unknown }).builderUnits = [{}];
    const out = generateMod(project(imp));
    expect(out.warnings.some((i) => i.severity === 'error' && i.componentId === imp.id && /something in it could not be written/.test(i.message))).toBe(true);
  });

  it('a change to a civilization with no row chosen says only to pick one', () => {
    const t = newTweak('Civ change');
    t.area = 'civilization';
    t.row = { existing: '' };
    const all = issuesOf(t);
    expect(all.some((i) => /Palace|Settler/.test(i.message))).toBe(false);
    expect(all.length).toBeGreaterThan(0);
  });
});

describe('the editor shows stray words and images with Remove, and Go to lands there', () => {
  it('a unit with an image at a place it has none and words for a text it has none', async () => {
    const u = newUnit('Stray Unit');
    u.assets = { dawnOfMan: 'img' };
    u.texts = { Quote: 'No quote here' };
    const { c, saveProject } = await mountOn([u], 'Stray Unit');
    const section = c.querySelector('.fc-stray')!;
    expect(section.textContent).toMatch(/Words for Quote: “No quote here”/);
    const go = Array.from(c.querySelectorAll('.fc-problems li')).find((li) => /does not have here/.test(li.textContent ?? ''))!.querySelector('button')!;
    await click(go);
    await new Promise((r) => setTimeout(r, 60));
    expect(document.activeElement?.closest('[data-field]')?.getAttribute('data-field')).toBe('texts.Quote');
    await click(c.querySelector('button[aria-label="Remove the words for Quote"]')!);
    await click(c.querySelector('button[aria-label="Remove the image for dawnOfMan"]')!);
    expect(c.querySelector('.fc-stray')).toBeNull();
    void saveProject;
  });
});

// @vitest-environment jsdom
/**
 * "This name is plural" (`namePlural`, core/pluralName.ts): the name's own text row is marked `Plurality` 2, so the
 * game's sentences agree with it; and a change that renames an item the game marks so keeps the mark.
 */

import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { duplicateComponent, newBuilding, newCivilization, newImprovement, newPromotion, newResource, newTweak, newUnit, newWonder } from '../src/core/factory';
import { generateMod, TRANSLATIONS_FILE } from '../src/core/generate';
import { GAME_LANGUAGES } from '../src/core/languages';
import { loadProject } from '../src/core/migrate';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import { gameNameIsPlural, PLURAL_NAME_FIELD, PLURAL_NAME_KINDS } from '../src/core/pluralName';
import { COMPONENT_KINDS } from '../src/core/registry';
import { layoutWords } from '../src/core/schema/editorLayout';
import { baseTypeInTable } from '../src/core/schema/catalog';
import { GAME_PLURAL_NAMES } from '../src/core/schema/gamePluralNames.generated';
import type { ModComponent, ModProject, NewKind, TweakComponent } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { buttonByText, click, mountApp } from './support/renderer';
import { markedProject } from './support/ownFiles';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = markedProject('Plurals', 'Test');
  p.components.push(...components);
  return p;
};
const file = (p: ModProject, path: string) => generateMod(p).files.find((f) => f.path === path)!.content;
/** The tags of a table's rows marked `Plurality` 2. */
function marked(xml: string, table: string): string[] {
  const block = new RegExp(`<${table}>([\\s\\S]*?)</${table}>`).exec(xml)?.[1] ?? '';
  return [...block.matchAll(/<Row Tag="([^"]+)">([\s\S]*?)<\/Row>/g)].filter((m) => m[2]!.includes('<Plurality>2</Plurality>')).map((m) => m[1]!);
}
const english = (p: ModProject) => marked(file(p, 'XML/GameText.xml'), 'Language_en_US');
const plural = <C extends ModComponent>(c: C): C => ({ ...c, namePlural: true });

describe('a new item whose name is plural', () => {
  it.each([
    ['resource', newResource('Candy Canes'), 'TXT_KEY_RESOURCE_CANDY_CANES'],
    ['unit', newUnit('Snow Troops'), 'TXT_KEY_UNIT_SNOW_TROOPS'],
    ['building', newBuilding('Toy Works'), 'TXT_KEY_BUILDING_TOY_WORKS'],
    ['wonder', newWonder('Hanging Stockings'), 'TXT_KEY_BUILDING_HANGING_STOCKINGS'],
    ['civilization', newCivilization('The Elves'), 'TXT_KEY_CIVILIZATION_THE_ELVES_SHORT_DESC'],
  ])('%s: only its name row is marked, in English and wherever the English stands in', (_what, item, tag) => {
    const p = projectOf(plural(item));
    expect(english(p)).toEqual([tag]);
    const others = file(p, TRANSLATIONS_FILE);
    for (const l of GAME_LANGUAGES) expect(marked(others, l.table), l.code).toEqual([tag]);
    // Without the mark each file is what it was: no Plurality anywhere, and no other difference.
    const plain = generateMod(projectOf(item)).files;
    const now = generateMod(p).files;
    expect(now.map((f) => f.path)).toEqual(plain.map((f) => f.path));
    expect(now.map((f) => f.content.replaceAll('\t\t\t<Plurality>2</Plurality>\n', ''))).toEqual(plain.map((f) => f.content));
    expect(plain.some((f) => f.content.includes('Plurality'))).toBe(false);
  });

  it('a civilization’s full name is marked only when it is the plural name itself', () => {
    const civ = plural(newCivilization('The Elves'));
    const full = (Description: string) => english(projectOf({ ...civ, texts: { ...civ.texts, Description } })).includes('TXT_KEY_CIVILIZATION_THE_ELVES_DESC');
    expect(full('')).toBe(false);
    expect(full('The Elven Empire')).toBe(false);
    expect(full('The Elves')).toBe(true);
  });

  it('a translation keeps its own mark, and only it', () => {
    const canes = plural(newResource('Candy Canes'));
    canes.translations = [{ key: 'TXT_KEY_RESOURCE_{ITEM}', of: 'Candy Canes', words: { fr_FR: 'Sucre d’orge', de_DE: 'Zuckerstangen' }, plural: { de_DE: true } }];
    const xml = file(projectOf(canes), TRANSLATIONS_FILE);
    const table = (code: string) => GAME_LANGUAGES.find((l) => l.code === code)!.table;
    expect(marked(xml, table('fr_FR'))).toEqual([]);
    expect(marked(xml, table('de_DE'))).toEqual(['TXT_KEY_RESOURCE_CANDY_CANES']);
    expect(marked(xml, table('it_IT'))).toEqual(['TXT_KEY_RESOURCE_CANDY_CANES']);
  });

  it('is kept in the file and by a copy, said in the preview, and counted; a damaged value is refused', () => {
    const p = projectOf(plural(newResource('Candy Canes')));
    const saved = JSON.parse(JSON.stringify(p)) as ModProject;
    expect(loadProject(saved).components[0]!.namePlural).toBe(true);
    expect(duplicateComponent(p.components[0]!).namePlural).toBe(true);
    expect(generateMod(p).explain[0]!.details).toContain('This name is plural: the game writes “Candy Canes have”, not “Candy Canes has”.');
    expect(componentMethodsUsed(p.components[0]!).map((m) => m.id)).toContain('text.plural_name');
    const bad = JSON.parse(JSON.stringify(p)) as { components: Record<string, unknown>[] };
    bad.components[0]!.namePlural = 'yes';
    expect(() => loadProject(bad)).toThrow(/This name is plural/);
    expect(validateProject(bad as unknown as ModProject).filter((i) => i.field === PLURAL_NAME_FIELD)).toHaveLength(1);
    // A file from before it simply lacks it.
    expect('namePlural' in loadProject(JSON.parse(JSON.stringify(projectOf(newResource('Nuts'))))).components[0]!).toBe(false);
  });

  it('is offered for the four kinds the game’s sentences agree with, and written for no other', () => {
    const offered = COMPONENT_KINDS.filter((k) => k !== 'tweak' && layoutWords(k as NewKind, 'new').plural);
    expect([...offered].sort()).toEqual([...PLURAL_NAME_KINDS].sort());
    for (const item of [newImprovement('Sugar Works'), newPromotion('Wings')]) expect(english(projectOf(plural(item))), item.name).toEqual([]);
  });

  it('has its tick box under the name; unticking takes it out of the file', async () => {
    const saves: ModProject[] = [];
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>((_d, p) => {
      saves.push(JSON.parse(JSON.stringify(p)) as ModProject);
      return Promise.resolve();
    });
    const c = await mountApp(projectOf(newResource('Candy Canes')), { saveProject });
    await click(buttonByText(c.querySelector('.fc-side')!, /Candy Canes/)!);
    const box = () => c.querySelector<HTMLInputElement>(`[data-field="${PLURAL_NAME_FIELD}"] input`)!;
    expect(box().checked).toBe(false);
    expect(document.getElementById(box().getAttribute('aria-describedby')!)!.textContent).toMatch(/Tick this for a name such as “Candy Canes”/);
    const save = async () => {
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
        await new Promise((r) => setTimeout(r, 20));
      });
      return saves.at(-1)!.components[0]!;
    };
    await click(box());
    expect(box().checked).toBe(true);
    expect((await save()).namePlural).toBe(true);
    await click(box());
    expect(box().checked).toBe(false);
    expect('namePlural' in (await save())).toBe(false);
  });
});

describe('a change that renames one of the game’s items', () => {
  const rename = (area: TweakComponent['area'], existing: string, texts: Record<string, string>): TweakComponent => ({ ...newTweak('Rename'), area, row: { existing }, texts });

  it('keeps the plural mark of the game’s own name, and says so', () => {
    const p = projectOf(rename('resource', 'RESOURCE_HORSE', { Description: 'Ponies' }));
    expect(english(p)).toEqual(['TXT_KEY_RESOURCE_HORSE_RENAME_5CAM_NAME']);
    expect(generateMod(p).explain[0]!.details.join(' ')).toContain('renamed to “Ponies” (the game treats it as a plural, like the name it replaces)');
    expect(english(projectOf(rename('civilization', 'CIVILIZATION_AZTEC', { ShortDescription: 'The Mexica', Description: 'The Mexica Empire' })))).toEqual(['TXT_KEY_CIVILIZATION_AZTEC_RENAME_5CAM_NAME']);
  });

  it('marks nothing the game does not', () => {
    const p = projectOf(rename('resource', 'RESOURCE_IRON', { Description: 'Ore' }), rename('resource', 'RESOURCE_HORSE', { Help: 'Fast.' }));
    expect(generateMod(p).files.some((f) => f.content.includes('Plurality'))).toBe(false);
  });

  it('reads a list of rows the game has, as Brave New World leaves them', () => {
    for (const [key, types] of Object.entries(GAME_PLURAL_NAMES)) for (const t of types) expect(baseTypeInTable(key.split('.')[0]!, t), t).toBe(true);
    expect(gameNameIsPlural('Units', 'Description', 'UNIT_INFANTRY')).toBe(true);
    // Brave New World writes the Pyramids' name again, without the mark.
    expect(gameNameIsPlural('Buildings', 'Description', 'BUILDING_PYRAMID')).toBe(false);
  });
});

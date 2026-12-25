/** What the game's font can draw (src/core/gameFont.ts): the export writes plain marks for it, and the checks say which letters show as a gap. */
import { describe, expect, it } from 'vitest';
import { buildMod } from '../src/core/build';
import { EXAMPLE_PROJECTS } from '../src/core/examples';
import { newBuilding, newProject } from '../src/core/factory';
import { missingLetters, plainLetters, plainMarks } from '../src/core/gameFont';
import { mapSql, newMapPack } from '../src/core/mapPacks';
import type { ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';

const TYPED = 'Santa’s “workshop” – warm… at last';
const PLAIN = 'Santa\'s "workshop" - warm... at last';
const HELP = 'TXT_KEY_BUILDING_{ITEM}_HELP';

function project(help: string, french = ''): ModProject {
  const p = newProject('Santa’s mod', 'Zoë');
  p.properties.teaser = TYPED;
  p.properties.description = TYPED;
  const hall = newBuilding('Hall');
  hall.texts = { ...hall.texts, Help: help };
  if (french) hall.translations = [{ key: HELP, of: help, words: { fr_FR: french, ru_RU: french } }];
  p.components.push(hall);
  return p;
}
const file = (p: ModProject, name: RegExp) => String(buildMod(p, () => Buffer.alloc(0), { includeArt: false }).files.find((f) => name.test(f.path))!.content);
/** The words of the help text in one language's table. */
const inTable = (xml: string, table: string) => new RegExp(`<${table}>[\\s\\S]*?_HELP">\\s*<Text>([^<]*)</Text>`).exec(xml)![1]!.replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const said = (p: ModProject) => validateProject(p).filter((i) => /game’s own font/.test(i.message));

describe('marks with a plain twin', () => {
  it('are written plainly, with the words around them as they were', () => {
    expect(plainMarks(TYPED)).toBe(PLAIN);
    expect(plainMarks('1914–1918, warm—and dry')).toBe('1914-1918, warm - and dry');
    expect(plainMarks('l’été\u202f!')).toBe("l'été !");
    expect(plainMarks('e\u0301')).toBe('é');
    for (const same of ['Drøbak, «Œuvre», Dvořák', '[ICON_GOLD] {1_Num} it\'s "so"']) expect(plainMarks(same)).toBe(same);
  });

  it('in the texts of the languages the game draws with its own font, and as typed in the others', () => {
    const p = project(TYPED, 'L’atelier');
    expect(inTable(file(p, /GameText\.xml$/), 'Language_en_US')).toBe(PLAIN);
    const others = file(p, /GameTextTranslations\.xml$/);
    expect(inTable(others, 'Language_FR_FR')).toBe("L'atelier");
    expect(inTable(others, 'Language_DE_DE')).toBe(PLAIN);
    expect(inTable(others, 'Language_RU_RU')).toBe('L’atelier');
    expect(inTable(others, 'Language_JA_JP')).toBe(TYPED);
    // The project keeps what was typed, so no translation is taken for one of changed words.
    expect(validateProject(p).filter((i) => /changed since you translated/.test(i.message))).toEqual([]);
    expect(p.components[0]!.texts).toMatchObject({ Help: TYPED });
  });

  it('on the Mods screen and in the list of maps', () => {
    const modinfo = file(project('x'), /\.modinfo$/);
    expect(modinfo).toContain("<Name>Santa's mod</Name>".replace("'", modinfo.includes('Santa&apos;s') ? '&apos;' : "'"));
    expect(modinfo).toContain('<Authors>Zoë</Authors>');
    expect(modinfo).not.toMatch(/[‘’“”–…]/);
    expect(mapSql({ ...newMapPack('Maps/Vale.Civ5Map'), name: 'Mara’s Vale', folder: 'Mara’s', size: 'WORLDSIZE_DUEL' }, 'Maps/Vale.Civ5Map')).not.toContain('’');
  });
});

describe('letters the font lacks', () => {
  it('are named once an item, on the box that has them, with a word that would show', () => {
    expect(missingLetters('Łódź, Drøbak, “x”')).toEqual(['Ł', 'ź']);
    expect(plainLetters('Łódź')).toBe('Lódz');
    expect(plainLetters('Москва')).toBeUndefined();
    const p = project('The road to Łódź and Malmö.');
    expect(said(p).map((i) => [i.severity, i.field, i.message])).toEqual([
      ['warning', 'texts.Help', expect.stringMatching(/has “Ł” “ź” \(“Łódź”\)\. The game’s own font has no such letters, so players see a gap there .* Write “Lódz”, or leave them\.$/)],
    ]);
    expect(said(project(TYPED))).toEqual([]);
  });

  it('in a translation only for a language drawn by that font', () => {
    const p = project('Plain.', 'Vers Łódź');
    expect(said(p).map((i) => i.field)).toEqual([`translations#${HELP}`]);
    expect(said(p)[0]!.message).toContain('its French words');
  });

  it('are in no word of the shipped examples', () => {
    for (const e of EXAMPLE_PROJECTS) expect(said(e.build()).map((i) => i.message), e.slug).toEqual([]);
  });
});

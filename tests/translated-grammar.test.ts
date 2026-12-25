/**
 * The Gender and Plurality of a mod's translated names and adjectives, as the game's own rows of the kind have them: read
 * from the installed game's text files (Assets/DLC/.../Text/<language>, the rows of Civilizations, Units and Buildings).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { generateMod, TRANSLATIONS_FILE } from '../src/core/generate';
import { translatedRow } from '../src/core/languages';
import { loadProject } from '../src/core/migrate';
import type { Translation } from '../src/core/types';

/** The Gender and Plurality of a key in a language's table of an example mod. */
function example(slug: string) {
  const p = loadProject(JSON.parse(readFileSync(join(__dirname, '../examples', slug, 'project.5cam.json'), 'utf8')));
  const xml = generateMod(p).files.find((f) => f.path === TRANSLATIONS_FILE)!.content;
  return (table: string, tag: string) => {
    const block = new RegExp(`<Language_${table}>([\\s\\S]*?)</Language_${table}>`).exec(xml)![1]!;
    const row = new RegExp(`<Row Tag="${tag}">([\\s\\S]*?)</Row>`).exec(block)![1]!;
    const cell = (c: string) => new RegExp(`<${c}>([^<]*)<`).exec(row)?.[1] ?? null;
    return [cell('Gender'), cell('Plurality')];
  };
}

it('the North Pole: one is 1, and an adjective’s forms each have a gender and a number', () => {
  const of = example('north-pole');
  const civ = 'TXT_KEY_CIVILIZATION_XMAS_THE_NORTH_POLE';
  // As "Brésil", "Brasile|del Brasile|…", "Babilon|Babilonu|…", "Вавилон".
  for (const l of ['FR_FR', 'ES_ES', 'IT_IT', 'PL_PL', 'RU_RU']) expect(of(l, `${civ}_SHORT_DESC`), l).toEqual(['masculine', '1']);
  // As "Keltenreich" (neuter:vowel): the game's sentences then say "vom" and "dem".
  expect(of('DE_DE', `${civ}_SHORT_DESC`)).toEqual(['neuter:vowel', '1']);
  // The game's German leaders and units have none.
  expect(of('DE_DE', 'TXT_KEY_LEADER_XMAS_SANTA_CLAUS')).toEqual(['masculine', null]);
  expect(of('DE_DE', 'TXT_KEY_UNIT_XMAS_REINDEER_SLEIGH')).toEqual(['masculine', null]);
  // As "mongol|mongole|mongols|mongoles", and "Mongolski|…|mongolskie".
  for (const l of ['FR_FR', 'ES_ES', 'IT_IT']) expect(of(l, `${civ}_ADJECTIVE`), l).toEqual(['masculine|feminine|masculine|feminine', '1|1|2|2']);
  expect(of('PL_PL', `${civ}_ADJECTIVE`)).toEqual(['masculine|feminine|masculine|feminine|masculine|feminine|masculine|feminine', '1|1|2|2|1|1|2|2']);
  for (const l of ['DE_DE', 'RU_RU', 'JA_JP']) expect(of(l, `${civ}_ADJECTIVE`), l).toEqual([null, null]);
  // "Sanie" is a plural in Polish alone.
  expect(of('PL_PL', 'TXT_KEY_UNIT_XMAS_REINDEER_SLEIGH')).toEqual(['neuter', '2']);
  expect(of('FR_FR', 'TXT_KEY_UNIT_XMAS_REINDEER_SLEIGH')).toEqual(['masculine', '1']);
  // A text that is no name has none.
  expect(of('FR_FR', 'TXT_KEY_UNIT_XMAS_REINDEER_SLEIGH_HELP')).toEqual([null, null]);
});

it('Candy Canes: a plural name stays 2', () => {
  const of = example('candy-canes');
  for (const l of ['FR_FR', 'ES_ES', 'IT_IT', 'PL_PL', 'RU_RU', 'DE_DE']) expect(of(l, 'TXT_KEY_RESOURCE_XMAS_CANDY_CANES')[1], l).toBe('2');
});

it.each([
  ['fr_FR', 'Rôdeur|Rôdeurs', 'masculine', false, ['masculine', '1|2']],
  ['es_ES', 'Zoo|Zoos', 'masculine', false, ['masculine|masculine', '1|2']],
  ['es_ES', 'Pirámides|Pirámides', 'feminine', true, ['feminine|feminine', '2|2']],
  ['it_IT', 'Zoo|lo Zoo|uno Zoo', 'masculine', false, ['masculine', '1']],
  ['pl_PL', 'Kasba|Kasby|Kasbie|Kasbę|Kasby|Kasb|Kasbom|Kasby', 'feminine', false, ['feminine', '1|1|1|1|2|2|2|2']],
  ['ru_RU', 'Хан|хана|хану|хана|ханом|хане', 'masculine', false, ['masculine', '1']],
  ['fr_FR', 'Rôdeur', undefined, false, [null, '1']],
] as const)('a name in %s: %s', (code, words, gender, plural, expected) => {
  const t: Translation = { key: 'TXT_KEY_BUILDING_{ITEM}', of: 'X', words: { [code]: words } };
  if (gender) t.gender = { [code]: gender };
  if (plural) t.plural = { [code]: true };
  const row = translatedRow(t, code, undefined, 'building')!;
  expect([row.Gender, row.Plurality]).toEqual(expected);
});

it('a French adjective that starts with a vowel says so, one with h does not', () => {
  const of = (words: string) => translatedRow({ key: 'TXT_KEY_MINOR_CIV_{ITEM}_ADJ', of: 'X', words: { fr_FR: words } }, 'fr_FR', undefined)!.Gender;
  expect(of('éthiopien|éthiopienne|éthiopiens|éthiopiennes')).toBe('masculine:vowel|feminine:vowel|masculine:vowel|feminine:vowel');
  expect(of('hunnique|hunnique|hunniques|hunniques')).toBe('masculine|feminine|masculine|feminine');
  // One form alone: no list to match.
  expect(of('polaire')).toBeNull();
});

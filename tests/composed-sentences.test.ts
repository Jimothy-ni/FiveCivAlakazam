/**
 * Sentences put together from parts ("What this mod does", its headings, the problems) read as sentences, whatever is
 * set: every column and list of every kind of new item and every area of the game a change can be to, set in turn in a
 * project with one item of this mod of every kind (tests/support/composedSentences.ts).
 */
import { describe, expect, it } from 'vitest';
import { everySetting, sentencesOf } from './support/composedSentences';
import { childTableSpec, describeChildKey, describeChildRow, rowUnder, underLabel } from '../src/core/schema/childTables';
import { countOf, faster, possessive, severalOf, unitsOf } from '../src/core/format';

/** Said for a modder, or a key of the game kept as it is. */
const aside = (t: string) => t.replace(/ ?\(Modders:[^)]*\)/g, '').replace(/TXT_KEY_\w+/g, '');
/** Each fault, by what shows it. */
const FAULTS: Record<string, (text: string) => boolean> = {
  'a code name of the game': (t) => /\b[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+/.test(aside(t)),
  'a column by its code name': (t) => /\b[A-Z][a-z]+[A-Z][a-z]\w*/.test(aside(t)),
  // Every own item's Type starts with the project's prefix: its words in a sentence are the Type's, not the name typed.
  'an own item by its Type’s words': (t) => /\bxmas\b/i.test(t),
  'a word twice': (t) => /\b(?!that\b)(\p{L}+) \1\b/iu.test(t),
  'a name and then the same words': (t) => /(?:^|[;.] )([^:;.“”]{4,60}): (?:[+-]?\d+%? )?\1\b/i.test(t),
  'a straight apostrophe or quotation mark': (t) => /['"]/.test(aside(t)),
  'a value that is not there': (t) => /undefined|null\b|NaN|\[object/.test(t),
  'an ending s after ’s': (t) => /s’s\b/.test(t),
  'an empty place': (t) => / {2}|\.\.(?!\.)|,,|;;|: ?[;.,]|\( |\s[,;)]|:\s*$|\(\)|“”/.test(t),
  // “etc.,” and a name quoted with its own mark (“Bobbin!”.) are right.
  'two marks at one place': (t) => /[^.]\.\.(?!\.)|\.[:;,]|[:;,]\.(?!\d)|[!?]\.|[.!?…]”\.|[.,;:]…/.test(aside(t)),
  'a pack as the game’s files write it': (t) => /\p{L} & \p{L}/u.test(aside(t)),
  // “Combat strength 8 → 9”, but “City art type: none → Greek”.
  'a name run into its value': (t) => t.replace(/^(?:Changes|Its own values): /, '').split(/; |, (?=\p{Lu})/u).some((s) => /^[^:→“(]* [^\d:→“(+−]*(?:none|\p{Lu}[\p{Ll}]+) → /u.test(s)),
  'one of many': (t) => /(?<![\d.,])1 (?:victory points|delegates|hit points|specialist slots|turns|cities)\b/.test(t),
  'several of one': (t) => /\b[Gg]ives [2-9]\d* (?!Frost Guards)\p{L}+(?: \p{L}+)*(?<!s|men) when|(?<!\d)(?:[2-9]|\d\d+) free (?!.*(?:s|men)\b)/u.test(t),
  'a small letter to start with': (t) => /^\p{Ll}/u.test(t),
};
const faultsOf = (t: string) => Object.entries(FAULTS).filter(([, is]) => is(t)).map(([name]) => name);

describe.each([['new items', 'new'], ['changes to the game', 'change']])('every sentence about %s', (_, mode) => {
  it('is one', () => {
    const seen = new Map<string, string>();
    for (const s of everySetting(mode as 'new' | 'change')) for (const { from, text } of sentencesOf(s.project, s.from)) if (!seen.has(text)) seen.set(text, from);
    expect(seen.size).toBeGreaterThan(mode === 'new' ? 4500 : 6000);
    expect([...seen].flatMap(([text, from]) => faultsOf(text).map((f) => `${f} [${from}] ${text}`))).toEqual([]);
  }, 300_000);
});

describe('the faults', () => {
  it('are each seen', () => {
    const said = [
      'Builds unitcombat_xmas_sled_riders units 2% faster.', 'City look → ArtStyleType 1.', 'Building: Xmas Snow Kitchen.', 'Bombard cities cities.', 'Upgrades to: Upgrades to Pikeman.',
      'Yields from King Solomon\'s Mines.', 'Its undefined.', 'the Bakers’s ability', 'City names: .', '+1 delegates', 'Gives 1 victory points.', 'gives 2 Worker when finished', '2 free Archer.', 'clears Jungle',
      'Only Brave New World has.. Also:', 'It costs 2 Iron.: more.', 'It needs Gods & Kings.', 'Is it?.', 'Changes: City art type none → Greek.', 'Help text “It is.”.', 'Help text “It is,…”',
    ];
    expect(said.filter((s) => faultsOf(s).length === 0)).toEqual([]);
  });
});

describe('a row under its list’s name', () => {
  it('says once what the name says', () => {
    expect(underLabel('Upgrades to', 'Upgrades to Pikeman')).toBe('Pikeman');
    expect(underLabel('Yields in every city', '+2 Food in every city')).toBe('+2 Food');
    expect(underLabel('Next to a river', '+1 Gold next to a river')).toBe('+1 Gold');
    expect(underLabel('Needs a resource', 'Needs 1 Iron')).toBe('1 Iron');
    expect(underLabel('Resources it uses up', 'Uses up 2 Wheat')).toBe('2 Wheat');
    // What the row adds stays: where only some of the words agree, and a name that begins as the list's does.
    expect(underLabel('Happiness from other buildings', '+2 happiness from each Airport')).toBe('+2 happiness from each Airport');
    expect(underLabel('Great People it gives', 'Great Writer')).toBe('Great Writer');
  });
  it('names one thing alone, a Yes or No list by its answer, and an own item by its name', () => {
    const under = (table: string, row: Record<string, string | number>, names?: (t: string) => string | undefined) => rowUnder(childTableSpec(table)!, childTableSpec(table)!.label, row, names);
    expect(under('Civilization_Start_Along_Ocean', { StartAlongOcean: 0 })).toBe('no');
    expect(under('Trait_NoTrain', { UnitClassType: 'UNITCLASS_SETTLER' })).toBe('Settler');
    expect(under('Building_ClassesNeededInCity', { BuildingClassType: 'BUILDINGCLASS_XMAS_SNOW_KITCHEN' }, (t) => (/SNOW/.test(t) ? 'Snow Kitchen' : undefined))).toBe('Snow Kitchen');
    expect(describeChildKey(childTableSpec('Building_ResourceYieldChanges')!, { ResourceType: 'RESOURCE_WHEAT', YieldType: 'YIELD_FOOD' })).toBe('Food (Wheat)');
    expect(describeChildRow(childTableSpec('MultiUnitFormation_SlotEntries')!, { PrimaryUnitType: 'UNITAI_CITY_BOMBARD', SecondaryUnitType: 'UNITAI_CITY_BOMBARD' })).not.toMatch(/ or /);
  });
});

describe('names in a sentence', () => {
  it('in the plural, with a count, and with what is theirs', () => {
    expect(['Swordsman', 'Janissary', 'Ship of the Line', 'Infantry', 'Frost Guards', 'Scout'].map(severalOf)).toEqual(['Swordsmen', 'Janissaries', 'Ships of the Line', 'Infantry', 'Frost Guards', 'Scouts']);
    expect([countOf(1, 'Worker'), countOf(2, 'Worker')]).toEqual(['1 Worker', '2 Workers']);
    expect(['Scouts', 'Melee', 'Sled Riders'].map(unitsOf)).toEqual(['Scout units', 'Melee units', 'Sled Rider units']);
    expect(['The Bakers', 'Greece', '“The Elves”'].map(possessive)).toEqual(['The Bakers’', 'Greece’s', '“The Elves”’']);
    expect([faster(25), faster(-10)]).toEqual(['25% faster', '10% slower']);
  });
});

/** A search typed as a sentence into "Add to your mod" finds what it is about (renderer/src/addChoices.ts searchAddByWords). */
import { describe, expect, it } from 'vitest';
import { searchAdd, searchAddByWords } from '../src/renderer/src/addChoices';

const words = (query: string) => searchAddByWords(query, [], false).map((r) => r.words);

describe('a search typed as a sentence', () => {
  it.each([
    ['make units stronger', /^Unit → Combat strength/],
    ['how do I make my archers faster', /Archer/],
    ['I want cheaper wonders', /cost|wonder/i],
    ['give a city more happiness', /happiness/i],
    ['make the scout better', /Scout/],
    ['change how much gold a trade route gives', /trade route|gold/i],
    ['stronger swordsmen', /Swordsm|strength/],
  ])('%s', (query, first) => {
    expect(searchAdd(query, [], false), 'an exact find would come first').toEqual([]);
    const found = words(query);
    expect(found.slice(0, 3).some((w) => first.test(w)), found.slice(0, 5).join(' | ')).toBe(true);
  });

  it('finds nothing for words the game has nothing of, nor for a sentence with nothing in it', () => {
    expect(words('zxqv plorf')).toEqual([]);
    expect(words('how do I make it better')).toEqual([]);
  });
});

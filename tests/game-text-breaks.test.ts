/**
 * Line breaks typed in a text box reach the game's text as its own `[NEWLINE]`, whatever kind of item holds the text,
 * and a translation is written the same way as its English.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { newTextRegistry } from '../src/core/generate/shared';
import { validateProject } from '../src/core/validate';
import { BUILDING_ID_0 } from '../src/core/validate/freeOnlyAndUpgradeRules';
import { parseCsv } from '../src/core/vendor/modules/csv';

function project() {
  const p = newProject('Breaks', 'Tester');
  const b = newBuilding('Hall');
  b.texts = { ...b.texts, Help: 'One.\n\nTwo.', Civilopedia: 'A\r\nB', Strategy: 'S\u2028T' };
  const c = newCivilization('Roe');
  c.texts = { ...c.texts, DawnOfManQuote: 'Dawn.\n\nDay.' };
  c.ext.ability.texts = { Description: 'First.\nSecond.' };
  p.components.push(b, c);
  return { p, b };
}

describe('typed line breaks in the game’s text', () => {
  it('no text of a mod holds a raw line break', () => {
    const { p } = project();
    const xml = generateMod(p).files.filter((f) => /GameText/.test(f.path)).map((f) => String(f.content)).join('\n');
    const texts = [...xml.matchAll(/<Text>([^<]*)<\/Text>/g)].map((m) => m[1]!);
    expect(texts.filter((t) => /[\n\r\u2028\u2029]/.test(t))).toEqual([]);
    for (const t of ['One.[NEWLINE][NEWLINE]Two.', 'A[NEWLINE]B', 'S[NEWLINE]T', 'Dawn.[NEWLINE][NEWLINE]Day.', 'First.[NEWLINE]Second.']) expect(texts).toContain(t);
  });

  it('a text of one line is written as it is', () => {
    const t = newTextRegistry();
    t.add('A', '[NEWLINE]Requires a Barracks. ');
    expect(t.entries.get('A')).toBe('[NEWLINE]Requires a Barracks. ');
  });

  it('a translation with as many line breaks as its English gives no warning; one with fewer does', () => {
    const { p, b } = project();
    const help = (generateMod(p).writtenTexts ?? []).find((w) => w.owner === b.id && w.text.startsWith('One.'))!;
    const said = (words: string) => {
      b.translations = [{ key: help.key!, of: 'One.\n\nTwo.', words: { fr_FR: words } }];
      return validateProject(p).filter((i) => /number of line breaks|English .*changed/.test(i.message)).map((i) => i.message);
    };
    expect(said('Un.\n\nDeux.')).toEqual([]);
    expect(said('Un. Deux.')).toHaveLength(1);
  });
});

it('the building an ability can never give is the game’s building of ID 0', () => {
  const rows = parseCsv(readFileSync(join(__dirname, '../docs/reference/civ5db/Buildings.csv'), 'utf8').replace(/^\uFEFF/, ''));
  const [head, ...body] = rows as unknown as string[][];
  expect(body.find((r) => r[head!.indexOf('ID')] === '0')?.[head!.indexOf('Type')]).toBe(BUILDING_ID_0);
});

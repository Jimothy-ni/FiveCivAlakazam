/** Numbers the player guides state about the app and the game, held to the code they come from. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { POST_DEFINE_ROWS, POST_DEFINES_LEFT_OUT } from '../src/core/schema/postDefines';
import { BROWSE_RULES, ruleReader } from '../src/core/schema/ruleTopics';
import { SCRIPT_WORDS_BY_KIND } from '../src/core/schema/ruleWords';
import { allTexts, PART } from './support/appTexts';
import { motifs } from '../src/renderer/src/emblem';

const page = (name: string) => readFileSync(join(__dirname, '..', 'docs', name), 'utf8').replace(/\s+/g, ' ');
const read = (reader: string) => BROWSE_RULES.filter((r) => ruleReader(r.name) === reader).length;

it('global-rules.md counts the rules as the Game rules page does', () => {
  const rules = page('global-rules.md');
  expect(rules).toContain(`no code uses it (${read('unused')} rules,`);
  expect(rules).toContain(`nothing reads it at all (${read('none')})`);
  expect(rules).toContain(`where nothing in the game as shipped can act on it (${read('noEffect')},`);
  expect(rules).toContain(`over a mod's value when it loads (${read('fixed')},`);
  expect(rules).toContain(`not the rule (${read('screen')})`);
  expect(rules).toContain(`only the game's program reads it (${read('program')},`);
  expect(rules).toContain(`only when a map is made (${read('mapScript')},`);
  expect([POST_DEFINE_ROWS.length, POST_DEFINES_LEFT_OUT.length]).toEqual([41, 7]);
  expect(rules).toContain(`${POST_DEFINE_ROWS.length} guided choices and seven settings with no known effect`);
});

it('media.md counts the silhouettes of the icon designer', () => {
  expect(page('media.md')).toContain(`one of the ${Object.keys(motifs).length} silhouettes`);
});

it('gameplay-rules.md lists every effect that runs as a script, by the name the app gives it', () => {
  const table = readFileSync(join(__dirname, '../docs/gameplay-rules.md'), 'utf8').split('| Effect | Why it needs a script |')[1]!.split('\n\n')[0]!;
  const listed = [...table.matchAll(/^\| ([^|]+) \|/gm)].map((m) => m[1]!).filter((name) => !name.startsWith('--'));
  expect(listed.sort()).toEqual(Object.values(SCRIPT_WORDS_BY_KIND).map((w) => w.label).sort());
});

const GUIDES = ['../README', 'first-civilization', 'navigation', 'media', 'global-rules', 'gameplay-rules', 'maps', 'list-changes', 'game-tables'];
const plain = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
/** What a guide puts in bold, without the full stop or colon it ends a paragraph's first words with. */
const boldOf = (text: string) => [...text.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => plain(m[1]!).replace(/[.:]$/, ''));

describe('a name in bold', () => {
  // Every text of the app whole, a "…" and all, so that "Change…" is not found in "Change place…".
  const shown = allTexts().filter((t) => !/goalAnswers/.test(t.file) && t.of !== 'use');
  // A count, a mark or a remark in brackets at the end of a label is no part of its name.
  const ends = new RegExp(`^[${PART}\\s]+|[${PART}\\s]+$`, 'g');
  const whole = new Set(shown.flatMap((t) => [t.text, ...t.text.split('\n'), t.text.replace(ends, ''), t.text.replace(ends, '').replace(/ \([^()]*\)$/, '')]).map(plain));
  // One the app puts together: what is written of it has to be most of the name.
  const made = [...whole].filter((t) => t.includes(PART)).map((t) => {
    const parts = t.split(PART);
    return { least: parts.join('').replace(/\W/g, '').length, re: new RegExp(`^${parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*?')}$`) };
  });
  const inApp = (name: string) => [name, `${name}:`, `${name}.`].some((n) => whole.has(n)) || made.some((m) => m.least * 2 >= name.replace(/\W/g, '').length && m.least > 0 && m.re.test(name));

  // Names that are no words of the app, or that it puts together from an item's name.
  const others: Record<string, readonly string[]> = {
    'the game’s own screens and folders': ['Mods', 'MODS', 'Next', 'Additional Maps', "The game's MODS folder"],
    'of the computer, not of 5CAM': ['More info', 'Run anyway', 'App & browser control', 'Windows', 'Linux', 'Ctrl+F', 'Shift+F6', 'Up', 'Down'],
    'the start of a paragraph, or words that matter': ['Civilization V with the Brave New World expansion', 'A computer that runs 5CAM', 'Your project folder', 'The folder you chose for the zip to share', 'To remove 5CAM', 'To remove a mod',
      'background sound on the map', 'now-and-then sound', 'single player only', 'For a map that changes on each play', 'For a script that is plainly cut short', 'For a ready-made map', 'For several sizes', 'Not tried in a game yet'],
    'put together by the app from an item’s name or kind, or the first word of several': ['Design civilization icon…', 'Create', 'Change a game unit…', 'Back to Add to your mod', 'Make a new promotion', 'Open "New Promotion"', 'Scout', 'On foot, 2 tiles'],
  };

  it.each(GUIDES)('of %s is a button, tab, box or heading of the app, whole', (guide) => {
    const names = new Set(boldOf(page(`${guide}.md`)));
    expect(names.size).toBeGreaterThan(2);
    expect([...names].filter((n) => !inApp(n) && !Object.values(others).some((o) => o.includes(n)))).toEqual([]);
  });

  it('outside the app is still in a guide', () => {
    const all = new Set(GUIDES.flatMap((g) => boldOf(page(`${g}.md`))));
    expect(Object.values(others).flat().filter((n) => !all.has(n))).toEqual([]);
  });

  it('about where a new project goes is one of that very form', () => {
    // "Change…" is a button too, of the export: here only what the form under "New project" says counts.
    const form = new Set(shown.filter((t) => /\/(?:NewProject|Welcome)\.tsx$/.test(t.file)).map((t) => plain(t.text).replace(new RegExp(` ?${PART}.*$`), '')));
    const steps = ['../README', 'first-civilization'].map((g) => /\*\*New project\*\*.*?\*\*Create project\*\*/.exec(page(`${g}.md`))![0]);
    for (const step of [...steps, /\*\*Its folder\*\*.*?\*\*Change place…\*\*/.exec(page('navigation.md'))![0]]) {
      expect(boldOf(step)).toContain('Change place…');
      expect(boldOf(step).filter((n) => !form.has(n))).toEqual([]);
    }
  });
});

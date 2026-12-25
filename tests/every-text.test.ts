/**
 * The one vocabulary in every text of the source: strings, templates with what is written after a name in them, strings
 * joined with "+", the words of a list put together with plural(), and what stands between JSX tags
 * (tests/support/appTexts.ts). tests/vocabulary.test.ts looks at the finished words of labels and hints; this one at
 * whatever is written anywhere, so that a retired word cannot come back in a message, a note or a button.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { allTexts, isSeen, textsOfSource } from './support/appTexts';
import { bannedIn, BANNED_VISIBLE } from '../src/core/vocabulary';

/**
 * What is refused in the name of a box or the help under it only: a message may speak of a copy of a folder, of Steam or of
 * other mods, and a list "for modders" of the kinds of file.
 */
const IN_BOXES_ONLY = /^"based on <name>"$|^"Based on"; |^nothing: the app|^plain words|^words; a table name|^say what the player needs/;
/** The sentences written into a mod have the game's own form, its terms with a capital: tests/mod-texts.test.ts. */
const MOD_TEXTS = 'src/core/modTexts.ts';
const SMALL_LETTERS = /^small letters|^"golden age"$/;
const wrong = (text: string, file = '') => bannedIn(text).filter((b) => !IN_BOXES_ONLY.test(b.use) && !(file === MOD_TEXTS && SMALL_LETTERS.test(b.use)));

/** Texts where a word is right that is wrong nearly everywhere, each with why. One that no longer needs it fails. */
const RIGHT_HERE: Record<string, string> = {
  '◦ Trait': 'the English half of a code name (TRAIT_…), as older files hold it',
  'New Unit Type': 'the name such an item had before, so that one never renamed is still known',
  'New Encyclopedia Page': 'the name such a page had in 0.6.0, so that one never renamed is still known',
  " (its leader's scene is its own, ◦)": 'a remark in the SQL file of the mod',
  'Icons (with their rows in XML/IconAtlases.xml): ◦.': 'under “Technical details”, of the rows of a file',
  "Contribute this city's Production to the ◦ project. When it is complete, each civilization receives rewards based on how much it contributed.": 'what the game itself shows for its own projects, with its apostrophe',
};

/** Words under a name that end in a full stop, put before another mark: `${WHY}.`. */
const endedTwice = (sources: readonly string[]): string[] => {
  const ended = new Set(sources.flatMap((s) => [...s.matchAll(/\bconst ([A-Z][A-Z0-9_]+)(?:: string)? =\s*(['"`])(?:(?!\2)[^\\\n]|\\.)*[.!?]\2;/g)].map((m) => m[1]!)));
  return sources.flatMap((s) => [...s.matchAll(/\{(\w+)\}([.:;,])/g)].filter((m) => ended.has(m[1]!)).map((m) => m[1]! + m[2]!));
};

const texts = allTexts().filter(isSeen);

describe('every text of the app', () => {
  it('is reached, whatever it is written as', () => {
    expect(texts.length).toBeGreaterThan(9000);
    const src = 'const a = `Of ${name}\'s kind`; const b = "one " + n + " more"; f({ hint: x ? "yes" : "no way" }); plural(n, "row", "rows"); const c = <p>Two <b>{x}</b> three</p>;';
    expect(textsOfSource('x.tsx', src).map((t) => `${t.of}: ${t.text}`)).toEqual(["a: Of ◦'s kind", 'b: one ◦ more', 'hint: yes', 'hint: no way', 'plural(): row', 'plural(): rows', '<p>: Two ◦ three']);
  });

  it('holds no retired word', () => {
    const bad = texts.filter((t) => wrong(t.text, t.file).length && !(t.text in RIGHT_HERE)).map((t) => `${t.file}:${t.line} [${t.of}] ${t.text} — ${wrong(t.text, t.file).map((b) => b.use).join('; ')}`);
    expect(bad).toEqual([]);
  });

  it('promises no later version, and says what other mods do nowhere', () => {
    const promise = /\b5CAM\b[^.]{0,80}\byet\b|\bcannot (?:be made|be changed|bring|rewrite|change|make)\b[^.]{0,60}\byet\b|still to come|\bapp limit\b|\b(?:next|later|future) version of 5CAM\b/i;
    const others = /(?:^|[.;:\n]\s*|\bas )(?:most |many |other |published )?mods (?:give|do|use|write|change|set|name|ship)\b/i;
    const bad = texts.filter((t) => promise.test(t.text.replace(/not tried in a game yet/gi, '')) || others.test(t.text)).map((t) => `${t.file}:${t.line} ${t.text.slice(0, 160)}`);
    expect(bad).toEqual([]);
    for (const s of ['which 5CAM cannot rewrite yet.', 'A wonder of your own cannot be made yet.', 'its art is still to come']) expect(s).toMatch(promise);
    expect('Every line has 1; mods give their own lines 500').toMatch(others);
  });

  it('ends a sentence once: no two marks together, nor a mark after words that end in one', () => {
    const two = /[^.]\.\.(?!\.)|\.[:;,](?! ?◦?\w*\()|[:;,]\.(?!\d|\w)|[!?]\./;
    expect(texts.filter((t) => two.test(t.text)).map((t) => `${t.file}:${t.line} ${t.text}`)).toEqual([]);
    const sources = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !/generated|vendor|public/.test(f)).map((f) => readFileSync(`src/${f}`, 'utf8'));
    expect(endedTwice(sources)).toEqual([]);
    expect(endedTwice(["export const WHY = 'It is so.';", 'const a = `${WHY}.`; const b = <li>{WHY}: more</li>; const c = `${WHY} Then.`;'])).toEqual(['WHY.', 'WHY:']);
  });

  it('gives the size of a picture in one form: 512×512', () => {
    // Refusals too, which reach the screen as they are thrown.
    expect(allTexts().filter((t) => /◦ [×x] ◦(?:,| pixels)/.test(t.text)).map((t) => `${t.file}:${t.line} ${t.text}`)).toEqual([]);
  });

  it('needs every exception it names', () => {
    const now = new Set(texts.filter((t) => wrong(t.text, t.file).length).map((t) => t.text));
    expect(Object.keys(RIGHT_HERE).filter((t) => !now.has(t))).toEqual([]);
    expect(Object.values(RIGHT_HERE).every((why) => why.length > 10)).toBe(true);
  });

  it('would catch each retired wording', () => {
    const caught = (code: string) => textsOfSource('src/core/x.tsx', code).filter(isSeen).some((t) => wrong(t.text).length > 0);
    for (const code of [
      'const s = `${name}\'s value`;',
      'const s = <p>0 removes {base ? `${base}\'s` : "its"} amount</p>;',
      'say(`the setting ${x}, which every line needs`);',
      'say("Remove that " + "line from Requires.");',
      'plural(n, "row", "rows");',
      'const s = <li>Taken out: {what}, by {name}.</li>;',
      'say(`so taking ${x} out here does nothing`);',
      'say(`so taking the improvement out here does nothing`);',
      'say("Take the science out of this building.");',
      'const s = { hint: "As for food." };',
      'const s = { hint: "As for food. 0 means a city is never short of gold." };',
      'const s = { hint: "As for a weak dispute, for each rival it has a strong dispute with." };',
      'say("The game lets it, but what its page shows has not been tried.");',
      'const s = { hint: "The picture shown when it ends: one of the game’s three projects’." };',
      'const s = <button>Put them back</button>;',
      'say(`choose “Needs it” for ${x} under Mod properties, Advanced, If this mod needs another mod.`);',
      'say("Tick it in Mod properties, under Saved games.");',
      'const s = { title: "Furthest a computer moves a unit" };',
      'const s = { hint: `Yields for every resident` };',
      'const s = { hint: "A rival’s Expansion priority." };',
      'const s = { label: "Beliefs that add Faith to it" };',
      'say(`Every member’s Gold changes by ${n}%.`);',
      'const s = { hint: "For example, \'Adds a civilization.\'" };',
      'say(`choose "${label}" instead`);',
      'const s = { hint: "It starts a Golden Age." };',
    ]) expect(caught(code), code).toBe(true);
    for (const code of [
      'say(`gives ${n} Faith and 2 Gold`);',
      'say(`3 techs in a row, row ${n} of the tree`);',
      'say("Take care: the last turn runs out here.");',
      'const s = { hint: "Higher: land is bought sooner.\\nIt works as for a fierce rival, for one it competes with." };',
      'const s = <summary>If this mod needs another mod {n}</summary>;',
      'const s = { hint: "Click a word with a dotted line." };',
      'const s = { hint: "Rename the file on your computer, or ask a computer player." };',
      'const s = { hint: "It stands in the Culture Overview; the plan has Culture 10." };',
      'q.push("SELECT row FROM x");',
      'const s = { search: "computer row" };',
    ]) expect(caught(code), code).toBe(false);
    expect(BANNED_VISIBLE.every((b) => !b.pattern.global)).toBe(true);
  });
});

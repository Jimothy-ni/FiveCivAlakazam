/**
 * The glossary (src/core/glossary.ts) and how its words are found (glossaryMarks.ts): every entry explained and used,
 * every word inside a tip leading to an entry, and only the right sense marked.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLOSSARY, GLOSSARY_BY_ID } from '../src/core/glossary';
import { markTerms, MOST_MARKS, setOwnNames } from '../src/core/glossaryMarks';
import { allSettings } from '../src/core/settings';
import { bannedIn } from '../src/core/vocabulary';
import { newProject, newPromotion, newUnit } from '../src/core/factory';
import { allTexts, isSeen } from './support/appTexts';
import { sentences } from './support/sentences';

const marks = (text: string, o?: Parameters<typeof markTerms>[1]) => markTerms(text, o).flatMap((m) => (m.id ? [`${m.text}>${m.id}`] : []));
const ids = (text: string, o?: Parameters<typeof markTerms>[1]) => markTerms(text, o).flatMap((m) => (m.id ? [m.id] : []));
const inTip = (id: string) => ids(GLOSSARY_BY_ID.get(id)!.text, { inTip: true, skip: [id] });

afterEach(() => setOwnNames(null));

describe('the entries', () => {
  it('each has an id of its own, a name, and a plain explanation of one to four sentences', () => {
    expect(GLOSSARY_BY_ID.size).toBe(GLOSSARY.length);
    for (const e of GLOSSARY) {
      expect(e.id, e.id).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      expect(e.name.trim().length, e.id).toBeGreaterThan(2);
      expect(e.forms.length + (e.pattern ? 1 : 0), e.id).toBeGreaterThan(0);
      expect(e.text, e.id).toMatch(/^[A-Z“].{30,330}\.$/);
      expect(sentences(e.text).length, e.id).toBeLessThanOrEqual(4);
      expect(bannedIn(`${e.name}. ${e.text}`).map((b) => b.use), e.id).toEqual([]);
      for (const f of e.forms) expect(f, e.id).toBe(f.toLowerCase());
    }
  });

  it('no word leads to two entries', () => {
    const forms = GLOSSARY.flatMap((e) => e.forms);
    expect(forms.filter((f, i) => forms.indexOf(f) !== i)).toEqual([]);
  });

  it('every word leads to its own entry, and none is one that cannot be found', () => {
    for (const e of GLOSSARY) for (const f of e.forms) {
      // A word that is marked only beside others is tried beside them.
      const beside = e.near ? ' city-state religion leader tile policy cities congress; an empty box keeps' : '';
      expect(ids(`The ${f} here.${beside}`, { inTip: true }), `${e.id}: ${f}`).toContain(e.id);
    }
  });

  it('every word marked inside a tip leads to an entry, never to the tip it stands in', () => {
    for (const e of GLOSSARY) {
      const links = inTip(e.id);
      expect(links, e.id).not.toContain(e.id);
      for (const l of links) expect(GLOSSARY_BY_ID.has(l), `${e.id} > ${l}`).toBe(true);
    }
  });

  it('most tips lead on, and from any of those one can go at least five deep', () => {
    const leaf = GLOSSARY.filter((e) => inTip(e.id).length === 0).map((e) => e.id);
    // 5CAM's own words and two that need no other.
    expect(leaf.length, leaf.join(', ')).toBeLessThanOrEqual(10);
    const depth = (id: string, around: string[]): number => {
      if (around.length >= 5) return around.length;
      return Math.max(around.length, ...ids(GLOSSARY_BY_ID.get(id)!.text, { inTip: true, skip: [...around, id] }).map((n) => depth(n, [...around, id])));
    };
    // "Keep" leads only to "Based on", where it ends.
    for (const e of GLOSSARY) if (!leaf.includes(e.id) && e.id !== 'keep') expect(depth(e.id, []), e.id).toBeGreaterThanOrEqual(5);
  });

  it('no entry is unused: each is marked in a hint or label of a setting, in the app’s other words, or inside another tip that is', () => {
    // Marked as the app marks them, in texts a person comes to see: a word of the code is no use of an entry.
    const texts = new Set([...allSettings().flatMap((s) => [s.label, s.hint ?? '']), ...allTexts().filter(isSeen).filter((t) => !/^src\/core\/glossary/.test(t.file)).map((t) => t.text)]);
    const used = new Set([...texts].flatMap((t) => ids(t, { most: Infinity })));
    for (let grew = true; grew; ) {
      const before = used.size;
      for (const id of [...used]) for (const l of inTip(id)) used.add(l);
      grew = used.size > before;
    }
    expect(GLOSSARY.filter((e) => !used.has(e.id)).map((e) => e.id)).toEqual([]);
  });
});

describe('finding the words', () => {
  it('takes whole words with their forms, the longest there is, each entry once', () => {
    expect(marks('Promotions and one promotion.')).toEqual(['Promotions>promotion']);
    expect(marks('The promotion’s name.')).toEqual(['promotion>promotion']);
    expect(marks('Great Person points, not a Great Person.')).toEqual(['Great Person points>great-person-points', 'Great Person>great-person']);
    expect(marks('A demotion, a goldsmith, the eraser and a pre-era thing.')).toEqual([]);
    expect(marks('City-states and the city.')).toEqual(['City-states>city-state']);
  });

  it('puts the text together again, letter by letter', () => {
    for (const s of allSettings()) if (s.hint) expect(markTerms(s.hint).map((m) => m.text).join('')).toBe(s.hint);
  });

  it('marks at most three in a hint, and yields give way to rarer words', () => {
    expect(marks('Food, production and gold for each specialist in a golden age.')).toEqual(['Food>food', 'specialist>specialist', 'golden age>golden-age']);
    for (const s of allSettings()) expect(ids(s.hint ?? '').length).toBeLessThanOrEqual(MOST_MARKS);
  });

  it('marks beliefs, the least known, in the first sentence of the start page', () => {
    const page = readFileSync(join(process.cwd(), 'src/renderer/src/Welcome.tsx'), 'utf8');
    const first = /<p className="fc-intro">\s*<Terms>([^<]*)</.exec(page)![1]!.replace(/\s+/g, ' ');
    expect(ids(first)).toContain('belief');
  });

  it('marks the everyday words only inside a tip', () => {
    expect(ids('A unit in a city on a tile.')).toEqual([]);
    expect(ids('A unit in a city on a tile.', { inTip: true })).toEqual(['unit', 'city', 'tile']);
  });

  it('takes the right sense only', () => {
    // A box or a button by its label, and the word keep.
    expect(ids('Set “Combat strength” above, or press “Keep these promotions”.')).toEqual([]);
    expect(ids('Keep it small, and keep the base.')).toEqual([]);
    expect(ids('A rule left on “Keep” is the building’s.')).toEqual(['keep']);
    expect(ids('It has the value shown, as “Keep (20)”.')).toEqual(['keep']);
    expect(ids('A blank box adds nothing.')).toEqual([]);
    // Influence of a city-state, not of culture; a level of a unit, not the next step of a list; ally of a city-state.
    expect(ids('Influence with each city-state.')).toEqual(['influence', 'city-state']);
    expect(ids('Added for cultural influence.')).toEqual([]);
    expect(ids('Above this score (and below the next level up).')).toEqual([]);
    expect(ids('It calls you an ally.')).toEqual([]);
    expect(ids('Pressure on the leader.')).toEqual([]);
    // The game's names for its items, and the difficulty level Settler.
    expect(ids('Faith Healers: 30. Shown in the Culture Overview.')).toEqual([]);
    expect(ids('Settler 100, Prince 50.')).toEqual([]);
    expect(ids('BUILDING_GOLD, Policy_Faith, gold.png (Modders: Gold)')).toEqual([]);
  });

  it('takes the right sense in every box name and line: what was wrong once stays right', () => {
    // An improvement that turns into another, and a unit a ruin changes for nothing, are not the upgrade one pays for.
    for (const s of ['Improvement upgrade time (%)', 'Improvement upgrade speed (%)', 'Specialist upgrade (%)', 'Turns to upgrade', 'River-side upgrade speed (%)', 'Coastal upgrade speed (%)', 'Hills upgrade speed (%)', 'Fresh-water upgrade speed (%)', 'Upgrades into', 'Ancient ruin upgrade', 'None: ruins never upgrade it'])
      expect(ids(s), s).not.toContain('upgrade');
    for (const s of ['Unit upgrade cost change (%)', 'Base gold to upgrade a unit', 'The Warrior upgrades to the Swordsman.', 'Lost when the unit upgrades', 'No older unit upgrades into yours.']) expect(ids(s), s).toContain('upgrade');
    const improvements = allSettings().filter((s) => /^Improvements\b/.test(s.table ?? ''));
    expect(improvements.length).toBeGreaterThan(20);
    for (const s of improvements) for (const text of [s.label, s.hint ?? '']) expect(ids(text, { most: Infinity }), text).not.toContain('upgrade');
    // Letters, a metal, a place on the map, a technology's name, a city's walls.
    expect(ids('It has only capital letters, numbers and _.')).toEqual([]);
    expect(ids('Formal Liturgy: +1 Faith from gold.')).toEqual(['faith']);
    expect(ids('The Mint adds 2 Gold to worked Gold and Silver.')).toEqual([]);
    expect(ids('A land wonder also needs “Avoids the coast” on No.')).toEqual([]);
    expect(ids('Mt. Fuji and the other mountain wonders have it.')).toEqual([]);
    expect(ids('Military Science unlocks it.')).toEqual([]);
    expect(ids('City healing per turn')).toEqual([]);
    expect(ids('Unit healing in city')).toEqual(['healing']);
    // The kinds of victory lead to their own entries, not to science and culture.
    expect(inTip('victory')).toEqual(['domination-victory', 'science-victory', 'cultural-victory', 'diplomatic-victory', 'score']);
  });

  it('never marks a name the project uses, wherever it stands', () => {
    const p = newProject('Names', 'Builder');
    p.components.push(newUnit('Golden Age Rider'));
    expect(ids('Golden Age Rider starts a golden age.')).toEqual(['golden-age']);
    expect(marks('Golden Age Rider is strong.')).toEqual(['Golden Age>golden-age']);
    setOwnNames(p);
    expect(marks('Golden Age Rider is strong.')).toEqual([]);
    expect(marks('Golden Age Rider starts a golden age.')).toEqual(['golden age>golden-age']);
  });

  it('nor a file someone added, whatever words its name holds', () => {
    const file = 'Golden age and trade route.mp3';
    expect(ids(`${file} · 3.0 s`)).not.toEqual([]);
    setOwnNames({ ...newProject('Files', 'Builder'), assets: [{ id: 'a', originalName: file, fileName: 'a.wav', width: 0, height: 0 }] });
    expect(ids(`${file} · 3.0 s`)).toEqual([]);
    expect(ids('Starts a golden age.')).toEqual(['golden-age']);
  });

  it('a part of the project is not a name for its kind', () => {
    const p = newProject('Kinds', 'Builder');
    p.components.push(newPromotion('Swift Hooves'));
    setOwnNames(p);
    expect(ids('It has a promotion.')).toEqual(['promotion']);
  });
});

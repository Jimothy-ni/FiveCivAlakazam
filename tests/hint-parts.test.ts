/**
 * What of a hint stays under its box and what opens from "More" (src/core/hintParts.ts): split by its writer, and the
 * tip says only what the line above it does not. The whole list, every hint of every setting, is
 * tests/fixtures/hints-stay-and-move.txt: write it again with UPDATE_HINTS=1 and read what changed.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { hintParts, joinHints } from '../src/core/hintParts';
import { allSettings } from '../src/core/settings';
import { sentences } from './support/sentences';

/** The most characters under a box: about three lines of the narrowest column. */
const MOST_UNDER_A_BOX = 118;
/** A rest this short is not worth a press: it goes into the line while that stays within its limit. */
const TOO_SHORT_TO_HIDE = 40;
/** This share of a sentence's words in the line above it is saying it again. */
const SAID_AGAIN = 0.6;

const HINTS = [...new Set(allSettings().flatMap((s) => (s.hint ? [s.hint.replace(/\s*\(Modders: [^)]*\)/g, '').trim()] : [])))].filter(Boolean).sort();
const SPLIT = HINTS.map((h) => ({ h, ...hintParts(h) })).filter((p) => p.tip);
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
/** What a rule's limits, its game value and what wakes it add to its own words. */
const ADDED = / ?(?:Game value \S+$|(?:Above 0, it|It) matters only once .*?\.|At least \d+: the game divides by it\.|(?:At least|At most|Not below|Not above) -?\d+(?:\.\d+)?\.|From 0 to 1\.|Makes the number look neat; 1 shows the exact number\.)/g;
const ownWords = (stays: string) => stays.replace(ADDED, '').trim();

/** The words of a text that say something, without their endings. */
const SMALL = new Set('a an the of to in on for it its is are be as at by with from and or that this than then each every one you your they their them who which when while where if so no not only here there up out into any can does do has have had more most less least much many other others also after before until once will would what all these those was were been'.split(' '));
const words = (s: string) => new Set((s.toLowerCase().replaceAll('’s', '').match(/[a-z0-9-]+/g) ?? []).filter((w) => !SMALL.has(w)).map((w) => w.replace(/(?:ing|ed|es|s|e)$/, '')));

/** Sentences that share most of their words with the line and still say something of their own: what that is. */
const SAYS_MORE: Readonly<Record<string, string>> = {
  'The free buildings are those of the era the game starts in.': 'which era',
  'Every sea route’s gold is doubled, so the Harbor’s 100 is 1 Gold, then 2.': 'why 100 is 2 and not 1',
  'Every team that has ever been in the game counts for the drop.': 'dead teams count',
  'They are “Happiness in each city that follows it” and the list “Yields in every city that follows it”.': 'the names of the two settings',
};

describe('the two parts of a hint', () => {
  it('is split where its writer broke the line, whatever the sentences are, and nowhere else', () => {
    const hint = 'Higher means fewer lakes.\nEach land tile becomes a lake at a roll of 0. At most 60000.';
    expect(hintParts(hint)).toEqual({ stays: 'Higher means fewer lakes.', tip: 'Each land tile becomes a lake at a roll of 0. At most 60000.' });
    const whole = 'Gold each turn from every worked tile. For example, the Mint gives 2 on gold and silver tiles. It is shown in the city screen too.';
    expect(hintParts(whole)).toEqual({ stays: whole, tip: '' });
  });

  it('shows a game name that was asked for under the box, not in the tip', () => {
    expect(hintParts('Higher means fewer lakes.\nAt most 60000. (Modders: LAKE_PLOT_RAND)')).toEqual({ stays: 'Higher means fewer lakes. (Modders: LAKE_PLOT_RAND)', tip: 'At most 60000.' });
    expect(hintParts('Gold each turn. (Modders: Building_Gold)')).toEqual({ stays: 'Gold each turn. (Modders: Building_Gold)', tip: '' });
  });

  it('puts hints together so that what stays of each stays, in order, and nothing is lost', () => {
    expect(joinHints('Gold each turn.', undefined, 'At most 20.')).toBe('Gold each turn. At most 20.');
    expect(joinHints('Lower: more gold.\nDivided by this.', 'At least 1.\nWhy not less: the game divides by it.', '', 'Game value 5.')).toBe(
      'Lower: more gold. At least 1. Game value 5.\nDivided by this. Why not less: the game divides by it.'
    );
    // A part with nothing to show, only something behind "More".
    expect(joinHints('\nOnly the log reads it.', 'Changing it does nothing.')).toBe('Changing it does nothing.\nOnly the log reads it.');
    expect(hintParts(joinHints('\nOnly the log reads it.'))).toEqual({ stays: 'Only the log reads it.', tip: '' });
  });
});

describe('every hint of the app', () => {
  it('says nothing twice: no sentence of a tip is in the line above it, or shares most of its words with it', () => {
    const again = SPLIT.flatMap(({ stays, tip }) => {
      const line = words(stays);
      return sentences(tip).filter((s) => {
        const own = [...words(s)];
        return stays.includes(s) || (own.length > 3 && own.filter((w) => line.has(w)).length / own.length >= SAID_AGAIN);
      });
    });
    expect([...new Set(again)].filter((s) => !(s in SAYS_MORE))).toEqual([]);
    // No exception outlives its sentence.
    expect(Object.keys(SAYS_MORE).filter((s) => !again.includes(s))).toEqual([]);
  });

  it('hides nothing that fits in the line', () => {
    expect(SPLIT.filter(({ stays, tip }) => tip.length <= TOO_SHORT_TO_HIDE && `${ownWords(stays)} ${tip}`.length <= MOST_UNDER_A_BOX).map((p) => p.h)).toEqual([]);
  });

  it('is whole sentences on both sides of the break', () => {
    const whole = /^(?:[A-Z“+-]|\d).*[.!?][”)]?$/;
    expect(SPLIT.filter(({ stays, tip }) => !whole.test(stays) || !whole.test(tip)).map((p) => p.h)).toEqual([]);
    // Read whole, as search and the preview's lists do, the two make one text.
    for (const { h, stays, tip } of SPLIT) expect(flat(h)).toBe(`${stays} ${tip}`);
  });

  it('is short under its box: one or two lines beside its neighbours, the limits of a rule and its game value aside', () => {
    expect(HINTS.map((h) => ownWords(hintParts(h).stays)).filter((s) => s.length > MOST_UNDER_A_BOX)).toEqual([]);
  });

  it('keeps in sight that something was not tried in a game', () => {
    // Where only a part of it is untried, the tip says which part.
    const part = ['Read only by the game’s program', 'The game building it looks like in the city.', 'Most of their bonuses add up.'];
    const hidden = SPLIT.filter(({ stays, tip }) => /\buntested\b|not tried in a game/i.test(tip) && !/\buntested\b|not tried|very likely|probably|may not|does nothing|only the picture/i.test(stays));
    expect(hidden.filter(({ h }) => !part.some((s) => h.startsWith(s))).map((p) => p.h)).toEqual([]);
  });

  it('is in the list of what stays and what opens from "More" (UPDATE_HINTS=1 writes it)', () => {
    const file = 'tests/fixtures/hints-stay-and-move.txt';
    const lines = HINTS.map((h) => {
      const { stays, tip } = hintParts(h);
      return tip ? `STAYS ${flat(stays)}\n${sentences(tip).map((m) => `  MORE ${flat(m)}`).join('\n')}` : `WHOLE ${flat(h)}`;
    });
    const chars = (l: string[]) => l.reduce((n, s) => n + s.length, 0);
    const text = `${HINTS.length} hints; ${SPLIT.length} in two parts. Under the boxes: ${chars(HINTS.map((h) => hintParts(h).stays))} of ${chars(HINTS)} characters.\n\n${lines.join('\n')}\n`;
    if (process.env.UPDATE_HINTS === '1') writeFileSync(file, text);
    expect(text).toBe(readFileSync(file, 'utf8'));
  });
});

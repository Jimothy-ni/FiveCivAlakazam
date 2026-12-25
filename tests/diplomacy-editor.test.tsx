// @vitest-environment jsdom
/**
 * A leader's own diplomacy lines on screen (tests/diplomacy.test.ts has the game's side): a new civilization's
 * "What the leader says" tab and a change to a game leader's, with lines by situation, focus that never drops, and
 * nothing a beginner should not read.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newCivilization, newTweak } from '../src/core/factory';
import type { CivilizationComponent, TweakComponent } from '../src/core/types';
import { field, mountOn, pickOption, savedComponent, tab, tabNames } from './support/clonedEditor';
import { click, unmountAll, wait } from './support/renderer';
import { act } from 'react';
import { moreOf } from './support/popover';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const LIST = 'Diplomacy_Responses';
const typeIn = (box: HTMLTextAreaElement, text: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
const boxes = (c: HTMLElement) => Array.from(field(c, LIST)!.querySelectorAll<HTMLTextAreaElement>('textarea'));
const adder = (c: HTMLElement) => field(c, LIST)!.querySelector<HTMLInputElement>('.fc-lines-add input')!;
const noCodes = (c: HTMLElement) => expect(c.querySelector('.editor')!.textContent).not.toMatch(/TXT_KEY_|RESPONSE_|LEADER_/);
const names = (root: ParentNode) => Array.from(root.querySelectorAll('[aria-label]')).map((e) => e.getAttribute('aria-label'));

describe('a new civilization’s leader lines', () => {
  it('a tab of its own: pick a situation, type lines, add and remove them with focus kept', async () => {
    const civ: CivilizationComponent = newCivilization('Atlantis');
    civ.ext.leader.name = 'Poseidon';
    const { c, saveProject } = await mountOn([civ], 'Atlantis');
    // On "Cities, text and speech", with its other words (a civilization has six tabs, the most an editor has).
    expect(tabNames(c)).not.toContain('What the leader says');
    await tab(c, 'Cities, text and speech');
    const list = field(c, LIST)!;
    expect(list.textContent).toMatch(/What the leader says/);
    expect(await moreOf(list)).toMatch(/nothing at all \(an empty speech box\)/);
    // Pick a situation: its heading, the note on what the game does, and a box for its first line, which has focus.
    await pickOption(adder(c), 'When you first meet');
    await wait(5);
    expect(boxes(c)).toHaveLength(1);
    expect(document.activeElement).toBe(boxes(c)[0]);
    expect(field(c, `${LIST}.RESPONSE_FIRST_GREETING`)!.textContent).toMatch(/no shared line for this: with no line here, the leader says nothing/);
    await typeIn(boxes(c)[0]!, 'Welcome to the deep.');
    // A second line under the same heading.
    await click(Array.from(list.querySelectorAll('button')).find((b) => b.textContent === 'Add a line')!);
    await wait(5);
    expect(boxes(c)).toHaveLength(2);
    expect(document.activeElement).toBe(boxes(c)[1]);
    await typeIn(boxes(c)[1]!, 'The tide brings you.');
    let saved = await savedComponent<CivilizationComponent>(saveProject, 'Atlantis');
    expect(saved.lists?.[LIST]?.added).toEqual([
      { ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'Welcome to the deep.' },
      { ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'The tide brings you.' },
    ]);
    // Every control is named for its situation, line and list: no two alike.
    const labels = names(field(c, LIST)!);
    expect(labels.filter((l, i) => labels.indexOf(l) !== i)).toEqual([]);
    expect(labels).toContain('When you first meet, line 2, in What the leader says');
    // Remove the second line: focus goes to the first; remove that too: to the adder.
    await click(list.querySelector('button[aria-label="Remove When you first meet, line 2, in What the leader says"]')!);
    await wait(5);
    expect(document.activeElement).toBe(boxes(c)[0]);
    await click(list.querySelector('button[aria-label="Remove When you first meet, line 1, in What the leader says"]')!);
    await wait(5);
    expect(boxes(c)).toHaveLength(0);
    expect(document.activeElement).toBe(adder(c));
    saved = await savedComponent<CivilizationComponent>(saveProject, 'Atlantis');
    expect(saved.lists?.[LIST]).toBeUndefined();
    noCodes(c);
  });

  it('a gap the situation fills is said under its heading; a situation the game never asks for is shown and can be removed', async () => {
    const civ: CivilizationComponent = newCivilization('Atlantis');
    civ.lists = {
      [LIST]: {
        added: [
          { ResponseType: 'RESPONSE_MINOR_CIV_COMPETITION', Response: 'Leave {1_CityState} alone.' },
          { ResponseType: 'RESPONSE_SUSPECT_YOU_OF_SPYING', Response: 'I see you.' },
        ],
      },
    };
    const { c, saveProject } = await mountOn([civ], 'Atlantis');
    await tab(c, 'Cities, text and speech');
    expect(field(c, `${LIST}.RESPONSE_MINOR_CIV_COMPETITION`)!.textContent).toMatch(/fills \{1_Name\} with the city-state’s name/);
    const stray = field(c, LIST)!.querySelector('[data-stray]')!;
    expect(stray.textContent).toMatch(/Saying they suspect you of spying: “I see you\.” \(not offered here\)/);
    noCodes(c);
    await click(Array.from(stray.querySelectorAll('button')).find((b) => b.textContent === 'Remove')!);
    const saved = await savedComponent<CivilizationComponent>(saveProject, 'Atlantis');
    expect(saved.lists?.[LIST]?.added).toEqual([{ ResponseType: 'RESPONSE_MINOR_CIV_COMPETITION', Response: 'Leave {1_CityState} alone.' }]);
  });
});

describe('a change to a game leader’s lines', () => {
  it('shows what the game leader already says, which can be removed, and takes lines of its own', async () => {
    const t: TweakComponent = { ...newTweak('Washington words'), name: 'Washington words', area: 'leader', row: { existing: 'LEADER_WASHINGTON' } };
    const { c, saveProject } = await mountOn([t], 'Washington words');
    expect(field(c, 'row')!.querySelector<HTMLInputElement>('[role=combobox]')!.value).toBe('America (Washington)');
    expect(tabNames(c)).toContain('Speech');
    await tab(c, 'Speech');
    const list = field(c, LIST)!;
    expect(list.textContent).toMatch(/When you first meet: the game’s own \d lines?/);
    noCodes(c);
    // Replace the first greeting: remove the game's row, add a line.
    await click(list.querySelector('button[aria-label^="Remove When you first meet: the game’s own"]')!);
    await pickOption(adder(c), 'When you first meet');
    await wait(5);
    await typeIn(boxes(c)[0]!, 'Welcome to the Union.');
    const saved = await savedComponent<TweakComponent>(saveProject, 'Washington words');
    expect(saved.lists?.[LIST]).toEqual({
      added: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'Welcome to the Union.' }],
      removed: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%' }],
    });
    noCodes(c);
  });
});

describe('the game’s own lines, quoted from the user’s game', () => {
  const paste = (box: HTMLTextAreaElement, text: string) =>
    act(async () => {
      box.focus(); box.click();
      box.setSelectionRange(box.value.length, box.value.length);
      const ev = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clipboardData', { value: { getData: () => text } });
      box.dispatchEvent(ev);
    });

  // Invented words standing in for what the main process reads from the user's own game (never shipped, never in tests).
  const bridge = {
    leaderLines: () =>
      Promise.resolve({ found: true as const, files: 1, lines: { 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%': ['Invented hello one.', 'Invented hello two.', 'Invented hello three.'] } }),
  };

  it('a game leader’s lines are quoted from the user’s game; after Remove, any of them can be kept as a line of your own', async () => {
    const t: TweakComponent = { ...newTweak('Washington words'), name: 'Washington words', area: 'leader', row: { existing: 'LEADER_WASHINGTON' } };
    const { c, saveProject } = await mountOn([t], 'Washington words', bridge);
    await tab(c, 'Speech');
    await wait(10);
    const list = field(c, LIST)!;
    const row = Array.from(list.querySelectorAll<HTMLElement>('[data-kept-row]')).find((li) => /When you first meet/.test(li.textContent ?? ''))!;
    const quoted = Array.from(row.querySelectorAll('.fc-kept-words li')).map((li) => li.textContent);
    expect(quoted).toEqual(['“Invented hello one.”', '“Invented hello two.”', '“Invented hello three.”']);
    expect(list.textContent).not.toMatch(/can find your Civilization V install/);
    await click(Array.from(row.querySelectorAll('button')).find((b) => b.textContent === 'Remove')!);
    const keep = () => Array.from(field(c, LIST)!.querySelectorAll<HTMLButtonElement>('button')).filter((b) => b.textContent === 'Keep as my line');
    const first = keep()[0]!;
    // Named by its row and its place in it.
    expect(first.getAttribute('aria-label')).toBe('Keep line 1 of When you first meet: the game’s own 3 lines, “Invented hello one.”, as a line of your own, in What the leader says');
    const firstWords = 'Invented hello one.';
    await click(first);
    await wait(5);
    // Focus goes to the next "Keep as my line" of the row.
    expect(document.activeElement?.textContent).toBe('Keep as my line');
    const saved = await savedComponent<TweakComponent>(saveProject, 'Washington words');
    expect(saved.lists?.[LIST]?.removed).toEqual([{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%' }]);
    expect(saved.lists?.[LIST]?.added).toHaveLength(1);
    expect(saved.lists?.[LIST]?.added).toEqual([{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'Invented hello one.' }]);
    expect(firstWords).toBe('Invented hello one.');
    expect(field(c, LIST)!.textContent).toMatch(/kept as your line, below/);
    noCodes(c);
  });

  it('without the game found, the rows are counted, not quoted, with one plain note', async () => {
    const t: TweakComponent = { ...newTweak('Washington words'), name: 'Washington words', area: 'leader', row: { existing: 'LEADER_WASHINGTON' } };
    const { c } = await mountOn([t], 'Washington words', { leaderLines: () => Promise.resolve({ found: false as const, why: 'notInLibraries' as const }) });
    await tab(c, 'Speech');
    await wait(10);
    const list = field(c, LIST)!;
    expect(list.textContent).toMatch(/When you first meet: the game’s own \d lines/);
    expect(list.querySelectorAll('.fc-kept-words')).toHaveLength(0);
    expect(list.textContent!.match(/The game’s own words are shown when 5CAM can find your Civilization V install\./g)).toHaveLength(1);
    // Remove still works; there is nothing to keep.
    await click(Array.from(list.querySelectorAll('button')).find((b) => b.textContent === 'Remove')!);
    expect(Array.from(field(c, LIST)!.querySelectorAll('button')).some((b) => b.textContent === 'Keep as my line')).toBe(false);
  });

  it('the note says where 5CAM looked and why, and Look again finds the game once it is there', async () => {
    let calls = 0;
    const later = {
      leaderLines: () =>
        Promise.resolve(
          calls++ === 0
            ? ({ found: false, why: 'notInLibraries' } as const)
            : ({ found: true, files: 1, lines: { 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%': ['Invented hello one.'] } } as const)
        ),
    };
    const t: TweakComponent = { ...newTweak('Washington words'), name: 'Washington words', area: 'leader', row: { existing: 'LEADER_WASHINGTON' } };
    const { c } = await mountOn([t], 'Washington words', later);
    await tab(c, 'Speech');
    await wait(10);
    const note = field(c, LIST)!.querySelector('[data-no-game-words]')!;
    expect(note.textContent).toMatch(/5CAM did not find Civilization V in your Steam libraries \(it looks for steamapps.common.Sid Meier's Civilization V in each.*connect it; if Steam has not run on this computer yet, start it once\. Then choose Look again\. Nothing is lost meanwhile: each of the game’s lines is counted, and Remove still works\./);
    await click(Array.from(note.querySelectorAll('button')).find((b) => b.textContent === 'Look again')!);
    await wait(10);
    expect(field(c, LIST)!.querySelector('[data-no-game-words]')).toBeNull();
    expect(field(c, LIST)!.querySelector('.fc-kept-words')!.textContent).toBe('“Invented hello one.”');
    expect(calls).toBe(2);
    // Focus moved from the gone button to the first game row's.
    expect(document.activeElement?.closest('[data-kept-row]')).toBeTruthy();
  });

  it('a DLC leader’s rows that give no words are not listed, and a note says why', async () => {
    const t: TweakComponent = { ...newTweak('Boudicca words'), name: 'Boudicca words', area: 'leader', row: { existing: 'LEADER_BOUDICCA' } };
    const { c } = await mountOn([t], 'Boudicca words');
    await tab(c, 'Speech');
    const list = field(c, LIST)!;
    expect(list.querySelectorAll('[data-kept-row]')).toHaveLength(2);
    expect(list.textContent).toMatch(/8 more entries of the game’s give no words .* removing them would change nothing/);
  });

  it('a new line’s missing words wait while it is typed; Go to lands on the line at fault; a paste becomes a line each', async () => {
    const civ: CivilizationComponent = newCivilization('Atlantis');
    civ.lists = { [LIST]: { added: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'Hello {1_Name}.' }, { ResponseType: 'RESPONSE_DEFEATED', Response: 'Bye.' }] } };
    const { c } = await mountOn([civ], 'Atlantis');
    await tab(c, 'Cities, text and speech');
    // A new line: "has no words" is held while its box has focus, and shows once focus leaves.
    await pickOption(adder(c), 'Asking you for a gift');
    await wait(5);
    const box = boxes(c)[2]!;
    expect(document.activeElement).toBe(box);
    expect(c.textContent).not.toMatch(/an entry has no words/);
    await act(async () => box.blur());
    await wait(5);
    expect(c.textContent).toMatch(/an entry has no words/);
    // Go to the gap warning's field: the first greeting's own line.
    const { focusField } = await import('../src/renderer/src/editors/shared/widgets');
    focusField(`${LIST}.RESPONSE_FIRST_GREETING.0`);
    await wait(30);
    expect(document.activeElement).toBe(boxes(c)[0]);
    // Paste three lines into the gift's box: three lines, focus on the last, said under the heading.
    await paste(boxes(c)[2]!, 'Spare some gold?\nOr food.\n\nOr iron.');
    await wait(5);
    const gift = field(c, `${LIST}.RESPONSE_REQUEST`)!;
    const giftBoxes = Array.from(gift.querySelectorAll<HTMLTextAreaElement>('textarea'));
    expect(giftBoxes.map((b) => b.value)).toEqual(['Spare some gold?', 'Or food.', 'Or iron.']);
    expect(document.activeElement).toBe(giftBoxes[2]);
    expect(gift.textContent).toMatch(/Pasted 3 lines: each is a line of its own here/);
  });

  it('the leader’s name and scene point to where its words are', async () => {
    const { c } = await mountOn([newCivilization('Atlantis')], 'Atlantis');
    expect(await moreOf(field(c, 'ext.leader.name')!)).toMatch(/What the leader says is on Cities, text and speech/);
  });
});

describe('keeping the game’s lines, and looking again', () => {
  const washington = (): TweakComponent => ({ ...newTweak('Washington words'), name: 'Washington words', area: 'leader', row: { existing: 'LEADER_WASHINGTON' } });
  // The same invented words in two situations (Elizabeth's "Welcome to England." is so in the game), and two lines that
  // a quote cut at 60 characters would make alike.
  const long = 'An invented greeting that runs on well past sixty characters, ending one way.';
  const long2 = 'An invented greeting that runs on well past sixty characters, ending another.';
  const words = {
    leaderLines: () =>
      Promise.resolve({
        found: true as const,
        files: 1,
        lines: { 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%': ['Welcome, friend.', long, long2], 'TXT_KEY_LEADER_WASHINGTON_GREETING_NEUTRAL_HELLO%': ['Welcome, friend.'] },
      }),
  };
  const removeRowOf = async (c: HTMLElement, what: RegExp) => {
    const row = Array.from(field(c, LIST)!.querySelectorAll<HTMLElement>('[data-kept-row]')).find((li) => what.test(li.textContent ?? ''))!;
    await click(Array.from(row.querySelectorAll('button')).find((b) => b.textContent === 'Remove')!);
    return () => Array.from(field(c, LIST)!.querySelectorAll<HTMLElement>('[data-kept-row]')).find((li) => what.test(li.textContent ?? ''))!;
  };

  it('every "Keep as my line" has a name of its own: its row and its place', async () => {
    const { c } = await mountOn([washington()], 'Washington words', words);
    await tab(c, 'Speech');
    await wait(10);
    await removeRowOf(c, /When you first meet/);
    await removeRowOf(c, /Greeting you, neutral/);
    const labels = Array.from(field(c, LIST)!.querySelectorAll('button')).filter((b) => b.textContent === 'Keep as my line').map((b) => b.getAttribute('aria-label'));
    expect(labels).toHaveLength(4);
    expect(new Set(labels).size).toBe(4);
  });

  it('Undo after keeping lines takes the kept copies out, and says so', async () => {
    const { c, saveProject } = await mountOn([washington()], 'Washington words', words);
    await tab(c, 'Speech');
    await wait(10);
    const row = await removeRowOf(c, /When you first meet/);
    await click(Array.from(row().querySelectorAll('button')).find((b) => b.textContent === 'Keep as my line')!);
    await click(Array.from(row().querySelectorAll('button')).find((b) => b.textContent === 'Undo')!);
    const saved = await savedComponent<TweakComponent>(saveProject, 'Washington words');
    expect(saved.lists?.[LIST]).toBeUndefined();
    expect(field(c, LIST)!.textContent).toMatch(/Your kept copy of a line was removed, since the game’s lines are back\./);
  });

  it('Look again: the same answer says so; a found answer never takes focus from a box being typed in', async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const bridge = {
      leaderLines: () => {
        calls++;
        if (calls <= 2) return Promise.resolve({ found: false as const, why: 'noDialogue' as const });
        return new Promise<{ found: true; files: number; lines: Record<string, string[]> }>((r) => (release = () => r({ found: true, files: 1, lines: { 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%': ['Hi.'] } })));
      },
    };
    const { c } = await mountOn([washington()], 'Washington words', bridge);
    await tab(c, 'Speech');
    await wait(10);
    const look = () => Array.from(field(c, LIST)!.querySelectorAll<HTMLButtonElement>('[data-no-game-words] button'))[0]!;
    expect(field(c, LIST)!.textContent).toMatch(/found the game’s folder, but there are no leader dialogue files in it\. In Steam, check the game’s files/);
    await click(look());
    await wait(10);
    expect(field(c, LIST)!.querySelector('[data-no-game-words]')!.textContent).toMatch(/^Looked again: no change\./);
    // Third ask: the user starts typing a line before the answer comes.
    await click(look());
    await pickOption(adder(c), 'When you first meet');
    await wait(5);
    const box = boxes(c)[0]!;
    expect(document.activeElement).toBe(box);
    await act(async () => release());
    await wait(10);
    expect(field(c, LIST)!.querySelector('.fc-kept-words')).toBeTruthy();
    expect(document.activeElement).toBe(box);
  });

  it('the web preview, which cannot read files, says so and offers no Look again', async () => {
    const { c } = await mountOn([washington()], 'Washington words', { leaderLines: () => Promise.resolve({ found: false as const, why: 'noBridge' as const }) });
    await tab(c, 'Speech');
    await wait(10);
    const note = field(c, LIST)!.querySelector('[data-no-game-words]')!;
    expect(note.textContent).toMatch(/web preview/);
    expect(note.querySelector('button')).toBeNull();
  });
});

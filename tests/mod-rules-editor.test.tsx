// @vitest-environment jsdom
/**
 * The rules about other mods under Mod properties, as a person edits them: reading an installed mod while the rules
 * change, replacing one mod with another, turning a mod into a download, and the problems that lead to them.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { buttonByText, chooseOption, click, mountApp, openFoldsAround, typeInto, unmountAll, wait } from './support/renderer';
import { newCivilization, newProject, newUnit } from '../src/core/factory';
import { newRule } from '../src/core/gameplay';
import { DLC_PACKAGES } from '../src/core/schema/packages';
import type { LearnedMod } from '../src/preload/api';
import type { ModProject, ModRelationship } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);

const [ONE, TWO, NEW, LATER] = ['1', '2', '3', '4'].map((n) => `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`) as [string, string, string, string];
const rule = (id: string, more: Partial<ModRelationship> = {}): ModRelationship => ({ relation: 'dependency', target: 'mod', id, title: `Mod ${id[0]}`, ...more });
const read = (id: string, version: number | null, more: Partial<LearnedMod> = {}): LearnedMod => ({ file: 'x', id, name: `Read ${id[0]}`, learned: { version, columns: [], tables: [], unread: [] }, ...more });

/** Mod properties with the rules open. `reads` are handed out in turn; each is finished by the test. */
async function open(rules: ModRelationship[], over: Parameters<typeof mountApp>[1] = {}, fill?: (p: ModProject) => void) {
  const p = newProject('Saga', 'T');
  p.components.push(newUnit('Tiger'));
  p.properties.modRelationships = rules;
  fill?.(p);
  const reads: ((r: LearnedMod | null) => Promise<void>)[] = [];
  const learnMod = () => new Promise<LearnedMod | null>((resolve) => reads.push(async (r) => act(async () => resolve(r))));
  const c = await mountApp(p, { learnMod, ...over } as Parameters<typeof mountApp>[1]);
  await click(buttonByText(c.querySelector('.fc-side')!, /Mod properties/)!);
  if (!buttonByText(c, 'Add a rule')) await click([...c.querySelectorAll('.editor summary')].find((s) => /^Advanced/.test(s.textContent!))!);
  // What a fold holds is made once the browser has said that it opened: a moment later, on a busy computer more.
  for (let i = 0; i < 100 && !buttonByText(c, 'Add a rule'); i++) await wait(10);
  await openFoldsAround(buttonByText(c, 'Add a rule')!);
  const box = (label: string) => c.querySelector<HTMLInputElement>(`.relationship-list [aria-label="${label}"]`);
  const text = (label: string) => box(label)?.value;
  const choose = async (n: number) => click(buttonByText(Array.from(c.querySelectorAll('.fc-entry-form'))[n - 1]!, /^Choose an installed mod/)!);
  const range = (n: number) => [text(`Rule ${n}: lowest version`), text(`Rule ${n}: highest version`)];
  return { c, reads, box, text, choose, range, rows: () => c.querySelectorAll('.fc-entry-form').length };
}

describe('a mod that cannot be read', () => {
  it('says why when the reason is in words, and not a system\'s own code', async () => {
    const tried = async (message: string) => {
      const e = await open([rule(ONE)], { learnMod: () => Promise.reject(new Error(message)) } as Parameters<typeof mountApp>[1]);
      await e.choose(1);
      return e.c.querySelector('.relationship-list')!.textContent;
    };
    expect(await tried('This mod’s files are too large for 5CAM to read.')).toContain('5CAM could not read the mod. This mod’s files are too large for 5CAM to read. Choose its .modinfo file again');
    expect(await tried("ENOENT: no such file or directory, open 'x.modinfo'.")).toContain('5CAM could not read the mod. Choose its .modinfo file again');
  });
});

describe('a slow read of an installed mod', () => {
  it('keeps what was changed in another rule and in its own while it ran', async () => {
    const e = await open([rule(ONE), rule(TWO)]);
    await e.choose(1);
    await typeInto(e.box('Rule 2: mod name')!, 'Changed');
    await typeInto(e.box('Rule 1: highest version')!, '7');
    await e.reads[0]!(read(NEW, 3));
    expect(e.text('Rule 1: mod id (or type it)')).toBe(NEW);
    expect(e.text('Rule 2: mod name')).toBe('Changed');
    expect(e.range(1)).toEqual(['3', '7']);
  });

  it('does not bring back a removed rule, nor land on the one that took its place', async () => {
    const e = await open([rule(ONE), rule(TWO)]);
    await e.choose(1);
    await click(e.c.querySelector('[aria-label="Remove rule 1"]')!);
    await e.reads[0]!(read(NEW, 3));
    expect(e.rows()).toBe(1);
    expect(e.text('Rule 1: mod id (or type it)')).toBe(TWO);
    expect(e.text('Rule 1: mod name')).toBe('Mod 2');
  });

  it('follows its rule when one above it is removed, its error too', async () => {
    const e = await open([rule(ONE), rule(TWO)]);
    await e.choose(2);
    await click(e.c.querySelector('[aria-label="Remove rule 1"]')!);
    await e.reads[0]!(read(NEW, 3));
    expect(e.text('Rule 1: mod id (or type it)')).toBe(NEW);
    await e.choose(1);
    await e.reads[1]!(read(NEW, 3, { id: null }));
    expect(e.c.querySelector('.fc-entry-form > .rj-error')!.textContent).toMatch(/does not record an id/);
  });

  it('takes the last read asked for, whichever ends last', async () => {
    const e = await open([rule(ONE)]);
    await e.choose(1);
    await e.choose(1);
    await e.reads[1]!(read(LATER, 5));
    await e.reads[0]!(read(NEW, 3));
    expect(e.text('Rule 1: mod id (or type it)')).toBe(LATER);
    expect(e.range(1)).toEqual(['5', '']);
  });

  it('still takes a read when a second choice is closed without a mod', async () => {
    const e = await open([rule(ONE)]);
    await e.choose(1);
    await e.choose(1);
    await e.reads[1]!(null);
    await e.reads[0]!(read(NEW, 3));
    expect(e.text('Rule 1: mod id (or type it)')).toBe(NEW);
  });

  it('leaves an id typed meanwhile, and a read ended after the page was left still counts', async () => {
    const e = await open([rule(ONE), rule(TWO)]);
    await e.choose(1);
    await e.choose(2);
    await typeInto(e.box('Rule 1: mod id (or type it)')!, LATER);
    await e.reads[0]!(read(NEW, 3));
    expect(e.text('Rule 1: mod id (or type it)')).toBe(LATER);
    await click(buttonByText(e.c.querySelector('.fc-side')!, /Tiger/)!);
    await e.reads[1]!(read(NEW, 3));
    await click(buttonByText(e.c.querySelector('.fc-side')!, /Mod properties/)!);
    await openFoldsAround(buttonByText(e.c, 'Add a rule')!);
    expect(e.text('Rule 2: mod id (or type it)')).toBe(NEW);
  });
});

describe('choosing another mod for a rule', () => {
  it('drops the old mod’s versions and name', async () => {
    const e = await open([rule(ONE, { minVersion: 2, maxVersion: 3 }), rule(TWO, { minVersion: 2, maxVersion: 3 })]);
    await e.choose(1);
    await e.reads[0]!(read(NEW, 8, { name: '' }));
    expect([...e.range(1), e.text('Rule 1: mod name')]).toEqual(['8', '', '']);
    await e.choose(2);
    await e.reads[1]!(read(LATER, null));
    expect([...e.range(2), e.text('Rule 2: mod name')]).toEqual(['', '', 'Read 4']);
  });

  it('keeps limits set by hand when the same mod is read again, and moves the one 5CAM filled in', async () => {
    const learned = read(ONE, 3).learned;
    const e = await open([rule(ONE, { minVersion: 3, maxVersion: 9, learned }), rule(`{${TWO}}`, { minVersion: 1, learned }), rule('', { title: '', maxVersion: 6 })]);
    for (const [n, r] of [[1, read(ONE, 5)], [2, read(TWO, 5)], [3, read(NEW, 5)]] as const) {
      await e.choose(n);
      await e.reads[n - 1]!(r);
    }
    expect([e.range(1), e.range(2), e.range(3)]).toEqual([['5', '9'], ['1', ''], ['5', '6']]);
  });
});

describe('turning a mod into a download', () => {
  it('drops the versions, says so and puts them back when asked', async () => {
    const e = await open([rule(ONE, { minVersion: 2, maxVersion: 3 }), rule(TWO)]);
    await chooseOption(e.box('Rule 1: with what') as unknown as HTMLSelectElement, 'dlc');
    expect(e.range(1)).toEqual(['', '']);
    const row = e.c.querySelector('.fc-entry-form')!;
    expect(row.textContent).toMatch(/versions 2 to 3.*removed/);
    await click(buttonByText(row, 'Undo: put back the versions')!);
    expect(e.range(1)).toEqual(['2', '3']);
    expect(row.textContent).not.toMatch(/removed/);
    // Nothing to put back: nothing said.
    await chooseOption(e.box('Rule 2: with what') as unknown as HTMLSelectElement, 'dlc');
    expect(e.c.querySelectorAll('.fc-entry-form')[1]!.textContent).not.toMatch(/put back the version/);
  });

  it('shows and edits the versions a saved rule about a download has', async () => {
    const e = await open([rule(DLC_PACKAGES[0]!.guid, { target: 'dlc', minVersion: 1, maxVersion: 4 })]);
    expect(e.range(1)).toEqual(['1', '4']);
    await typeInto(e.box('Rule 1: highest version')!, '5');
    expect(e.range(1)).toEqual(['1', '5']);
  });
});

describe('what a mod builds on and what it only loads after', () => {
  it('are said apart', async () => {
    const e = await open([rule(ONE)]);
    await e.choose(1);
    await e.reads[0]!(read(NEW, 1, { buildsOn: ['Base Mod'], loadsAfter: ['Side Mod'] }));
    const said = e.c.querySelector('.relationship-list')!.textContent!;
    expect(said).toContain('It only changes what Base Mod adds');
    expect(said).toContain('It loads after Side Mod when that mod is on too, and does not need it');
  });
});

describe('problems lead to their box', () => {
  const goTo = async (c: Element, words: RegExp) => {
    const li = Array.from(c.querySelectorAll('.editor .fc-problems li')).find((x) => words.test(x.textContent ?? ''))!;
    await click(buttonByText(li, 'Go to')!);
    await wait(150);
    return document.activeElement!;
  };

  it('a rule’s problem to that rule, and the versions a blank box stands for are on it', async () => {
    const e = await open([rule(ONE), rule(TWO, { minVersion: 1000 })]);
    expect((await goTo(e.c, /999/)).getAttribute('aria-label')).toBe('Rule 2: what this mod does');
    expect(e.box('Rule 2: highest version')!.placeholder).toMatch(/999/);
  });

  it('no game mode to the tick box, with a script effect in the mod too', async () => {
    const e = await open([], {}, (p) => {
      Object.assign(p.properties, { supportsSinglePlayer: false, supportsMultiplayer: true, supportsHotSeat: true });
      const civ = newCivilization('Atlantis');
      civ.ext.gameplayRules = [{ ...newRule('contact') }];
      p.components.push(civ);
    });
    const box = (await goTo(e.c, /no kind of game/)) as HTMLInputElement;
    expect(box.closest('label')!.textContent).toBe('Single player');
    await click(box);
    expect(e.c.querySelector('.editor .fc-problems')?.textContent ?? '').not.toMatch(/no kind of game/);
  });
});

it('a version the game cannot hold is not taken by its box', async () => {
  const saveProject = vi.fn(() => Promise.resolve());
  const e = await open([rule(ONE)], { saveProject } as never);
  const version = e.c.querySelector<HTMLInputElement>('[data-field="version"] input')!;
  await typeInto(version, '2147483648');
  expect(version.getAttribute('aria-invalid')).toBe('true');
  await typeInto(e.box('Rule 1: highest version')!, '2147483648');
  expect(e.box('Rule 1: highest version')!.getAttribute('aria-invalid')).toBe('true');
});

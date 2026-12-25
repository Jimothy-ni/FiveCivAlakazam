// @vitest-environment jsdom
/**
 * The Great Work editor opens with "What kind" first (writing, music,
 * artifact, painting), shows the boxes each kind reads, and gives a work to a Great Person's name from its own form,
 * keeping the work open and focus in place.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newGreatWork, newReligion, newTweak } from '../src/core/factory';
import type { GreatWorkComponent, TweakComponent } from '../src/core/types';
import { field, mountOn, pickOption, savedComponent, tabNames } from './support/clonedEditor';
import { moreOf } from './support/popover';
import { buttonByText, chooseOption, click, openIntro, typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';
const radios = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLInputElement>('.editor [data-field="GreatWorkClassType"] input[type=radio]'));
const nameBox = (c: HTMLElement) => field(c, 'carriedBy')!.querySelector<HTMLInputElement>('input[type=text], input:not([type])')!;

describe('the Great Work editor', () => {
  it('opens with "What kind" first and how it reaches a game', async () => {
    const { c } = await mountOn([newGreatWork('Saga of the Fens')], 'Saga of the Fens');
    expect(tabNames(c)).toEqual([]);
    expect(c.querySelector('h2.fc-only-section')?.textContent).toMatch(/^Basics/);
    expect(text(c)).toMatch(/A new Great Work, like the Odyssey or the Rosetta Stone/);
    const kinds = radios(c);
    expect(kinds.map((r) => r.getAttribute('aria-label'))).toEqual(['Writing', 'Music', 'Artifact', 'Painting or sculpture']);
    expect(kinds.map((r) => r.disabled)).toEqual([false, false, false, false]);
    expect(kinds[0]!.checked).toBe(true);
    // A writing may have a picture of its own; without one the game shows its background.
    expect(field(c, 'assets.image')!.textContent).toMatch(/for the others it may not show/);
    expect(await moreOf(field(c, 'assets.image')!)).toMatch(/game’s own background/);
    // A writing's boxes; an artifact's are not drawn while unset.
    for (const key of ['name', 'texts.Quote', 'ArchaeologyOnly', 'carriedBy']) expect(field(c, key), key).toBeTruthy();
    for (const key of ['ArtifactClassType', 'EraType']) expect(field(c, key), key).toBeNull();
    expect(field(c, 'carriedBy')!.textContent).toMatch(/Nothing in this mod makes it yet/);
    // No code on screen.
    expect(text(c)).not.toMatch(/GREAT_WORK_|ARTIFACT_|UNIT_WRITER/);
  });

  it('choosing Artifact shows its dig site and era and clears what a writing alone reads', async () => {
    const w: GreatWorkComponent = { ...newGreatWork('Rifle Shard'), columns: { GreatWorkClassType: 'GREAT_WORK_LITERATURE', ArchaeologyOnly: 1 } };
    const { c, saveProject } = await mountOn([w], 'Rifle Shard');
    await click(radios(c)[2]!);
    for (const key of ['ArtifactClassType', 'EraType']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'ArchaeologyOnly')).toBeNull();
    // It opens no page, so it has no picture to give.
    expect(field(c, 'assets.image')).toBeNull();
    // An artifact is found by archaeologists: no name to give it.
    expect(field(c, 'carriedBy')!.querySelector<HTMLButtonElement>('button:not(.rj-help)')).toBeNull();
    // What was taken out is said.
    expect(field(c, 'GreatWorkClassType')!.textContent).toMatch(/An artifact does not use “Found only by archaeologists”, so it was removed\./);
    // The era's blank is "no era", and only the eras a dig site can have are offered.
    const era = field(c, 'EraType')!;
    expect(era.textContent).toMatch(/No era: found for an era with no artifact of its kind/);
    await click(era.querySelector('[role=combobox]')!);
    expect(era.textContent).toMatch(/Industrial/);
    // Later eras are offered, said to be in some games only.
    expect(era.textContent).toMatch(/Modern \(only in some games\)/);
    const saved = await savedComponent<GreatWorkComponent>(saveProject, 'Rifle Shard');
    expect(saved.columns).toEqual({ GreatWorkClassType: 'GREAT_WORK_ARTIFACT' });
  });

  it('choosing a painting asks for its picture, offers the Great Artist’s names', async () => {
    const { c } = await mountOn([newGreatWork('Fen at Dusk')], 'Fen at Dusk');
    await click(radios(c)[3]!);
    expect(field(c, 'assets.image')!.textContent).toMatch(/Picture/);
    expect(field(c, 'assets.image')!.textContent).toMatch(/PNG, about 3 by 4 or 4 by 3\. A painting needs one/);
    expect(await moreOf(field(c, 'assets.image')!)).toMatch(/576 high/);
    expect(field(c, 'carriedBy')!.querySelector('input')!.getAttribute('aria-label')).toBe('Name of the Great Artist who carries it');
  });

  it('gives it a name on the game’s Great Writer from its own form: a new change, the work kept open, focus kept', async () => {
    const { c, saveProject } = await mountOn([newGreatWork('Saga of the Fens')], 'Saga of the Fens');
    const give = buttonByText(field(c, 'carriedBy')!, 'Give it this name') as HTMLButtonElement;
    expect(give.disabled).toBe(true);
    await act(async () => typeInto(nameBox(c), 'Aelfric of the Fens'));
    expect(give.disabled).toBe(false);
    await act(async () => { give.focus(); give.click(); });
    await click(give);
    // Still on the work, focus back in the name box, and the change listed in the side list.
    expect(c.querySelector('.editor h1, .editor h2')?.textContent ?? '').toMatch(/Great Work/);
    expect(document.activeElement).toBe(nameBox(c));
    expect(field(c, 'carriedBy')!.textContent).toMatch(/Added “Aelfric of the Fens” to the names of the game’s Great Writer, in a new change/);
    expect(field(c, 'carriedBy')!.textContent).toMatch(/Carried by the name “Aelfric of the Fens” \(Great Writer changes\)/);
    expect(buttonByText(field(c, 'carriedBy')!, 'Open Great Writer changes')).toBeTruthy();
    expect(c.querySelector('.fc-side')!.textContent).toMatch(/Great Writer changes/);
    const change = await savedComponent<TweakComponent>(saveProject, 'Great Writer changes');
    expect(change.row).toEqual({ existing: 'UNIT_WRITER' });
    expect(change.lists?.Unit_UniqueNames?.added).toEqual([{ UniqueName: 'Aelfric of the Fens', GreatWorkType: 'GREAT_WORK_SAGA_OF_THE_FENS' }]);
  });

  it('adds to this mod’s change to the Great Writer when it has one, and refuses a name it already holds', async () => {
    const writer = newTweak('My writers');
    writer.row = { existing: 'UNIT_WRITER' };
    writer.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Bede', GreatWorkType: 'GREAT_WORK_ODYSSEY' }] } };
    const { c, saveProject } = await mountOn([newGreatWork('Saga of the Fens'), writer], 'Saga of the Fens');
    await act(async () => typeInto(nameBox(c), 'bede'));
    await click(buttonByText(field(c, 'carriedBy')!, 'Give it this name')!);
    expect(field(c, 'carriedBy')!.textContent).toMatch(/“bede” is already one of the names of “My writers”/);
    await act(async () => typeInto(nameBox(c), 'Caedmon'));
    await click(buttonByText(field(c, 'carriedBy')!, 'Give it this name')!);
    const saved = await savedComponent<TweakComponent>(saveProject, 'My writers');
    expect(saved.lists?.Unit_UniqueNames?.added).toEqual([
      { UniqueName: 'Bede', GreatWorkType: 'GREAT_WORK_ODYSSEY' },
      { UniqueName: 'Caedmon', GreatWorkType: 'GREAT_WORK_SAGA_OF_THE_FENS' },
    ]);
  });
});

describe('changing a Great Work’s kind, its name and its era', () => {
  it('a change of kind can be undone, values and all, and says when a name still carries it', async () => {
    const w: GreatWorkComponent = { ...newGreatWork('Shard'), columns: { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_MEDIEVAL' } };
    const writer = newTweak('My writers');
    writer.row = { existing: 'UNIT_WRITER' };
    writer.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Bede', GreatWorkType: 'GREAT_WORK_SHARD' }] } };
    const { c, saveProject } = await mountOn([w, writer], 'Shard');
    expect(field(c, 'GreatWorkClassType')!.textContent).not.toMatch(/Undo/);
    await click(radios(c)[0]!);
    expect(field(c, 'GreatWorkClassType')!.textContent).toMatch(/A writing does not use “Dug up at” or “From the era”, so they were removed\./);
    const undo = buttonByText(field(c, 'GreatWorkClassType')!, 'Undo: put back artifact')!;
    await click(undo);
    // Back to the artifact card, its dig site and era restored; focus on the card it went back to.
    expect(radios(c)[2]!.checked).toBe(true);
    expect(document.activeElement).toBe(radios(c)[2]);
    const saved = await savedComponent<GreatWorkComponent>(saveProject, 'Shard');
    expect(saved.columns).toEqual({ GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_MEDIEVAL' });
    // From a writing carried by a name to an artifact: said at the cards.
    await click(radios(c)[0]!);
    await click(radios(c)[2]!);
    expect(field(c, 'GreatWorkClassType')!.textContent).toMatch(/The name of a Great Person still carries it, but none of the game’s Great People makes an artifact/);
  });

  it('Enter in the name box gives the name; a name taken is said with the holder’s name in quotes', async () => {
    const writer = newTweak('My writers');
    writer.row = { existing: 'UNIT_WRITER' };
    writer.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Bede', GreatWorkType: 'GREAT_WORK_ODYSSEY' }] } };
    const { c, saveProject } = await mountOn([newGreatWork('Saga of the Fens'), writer], 'Saga of the Fens');
    await act(async () => typeInto(nameBox(c), 'Bede'));
    await act(async () => nameBox(c).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(field(c, 'carriedBy')!.textContent).toMatch(/“Bede” is already one of the names of “My writers”/);
    await act(async () => typeInto(nameBox(c), 'Caedmon'));
    await act(async () => nameBox(c).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    const saved = await savedComponent<TweakComponent>(saveProject, 'My writers');
    expect(saved.lists?.Unit_UniqueNames?.added).toContainEqual({ UniqueName: 'Caedmon', GreatWorkType: 'GREAT_WORK_SAGA_OF_THE_FENS' });
  });

  it('every era is offered, the later ones said to be in some games only', async () => {
    const w: GreatWorkComponent = { ...newGreatWork('Shard'), columns: { GreatWorkClassType: 'GREAT_WORK_ARTIFACT' } };
    const { c } = await mountOn([w], 'Shard');
    await click(field(c, 'EraType')!.querySelector('[role=combobox]')!);
    const era = field(c, 'EraType')!.textContent ?? '';
    expect(era).toMatch(/Industrial/);
    expect(era).toMatch(/Modern \(only in some games\)/);
  });

  it('after the picture’s Remove, focus is on the import button, not the page', async () => {
    const w: GreatWorkComponent = { ...newGreatWork('Fen'), columns: { GreatWorkClassType: 'GREAT_WORK_ART' } };
    const { c } = await mountOn([w], 'Fen', {
      importAsset: (() => Promise.resolve({ id: 'a1', fileName: 'a1.png', originalName: 'fen.png', width: 600, height: 800 })) as never,
      readAssetDataUrl: () => Promise.resolve('data:image/png;base64,'),
    });
    await click(field(c, 'assets.image')!.querySelector('button')!);
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    const remove = Array.from(field(c, 'assets.image')!.querySelectorAll('button')).find((b) => /Remove/.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))!;
    await click(remove);
    const importButton = field(c, 'assets.image')!.querySelector('button')!;
    expect(importButton.textContent).toMatch(/Import PNG/);
    expect(document.activeElement).toBe(importButton);
  });
});

describe('the religion editor', () => {
  it('opens with its name, text and symbol, and says what a religion row is and is not', async () => {
    const { c } = await mountOn([newReligion('Way of the Fens')], 'Way of the Fens');
    expect(tabNames(c)).toEqual([]);
    expect(c.querySelector('h2.fc-only-section')?.textContent).toMatch(/^Basics/);
    for (const key of ['name', 'texts.Civilopedia', 'assets.icon']) expect(field(c, key), key).toBeTruthy();
    await openIntro(c);
    const t = text(c);
    expect(t).toMatch(/What a religion does comes from the beliefs its founder picks in a game/);
    expect(t).toMatch(/does not raise how many can be founded in a game/);
    expect(t).toMatch(/general religion symbol, until you import a picture/);
    expect(t).not.toMatch(/RELIGION_|ICON_RELIGION|MaxActiveReligions/);
  });
});

describe('a preferred religion, and undoing a change of kind', () => {
  it('a change to a game civilization: Preferred religion is one choice, and a pick replaces the game’s', async () => {
    const t = newTweak('America changes');
    t.area = 'civilization';
    t.row = { existing: 'CIVILIZATION_AMERICA' };
    const { c, saveProject } = await mountOn([newReligion('Fen Faith'), t], 'America changes');
    // Its list is on one of the change's tabs, maybe in a fold: open each tab and its folds until it is drawn.
    let list: HTMLElement | null = null;
    for (const tab of Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'))) {
      await click(tab);
      for (const d of Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details'))) {
        await act(async () => {
          d.open = true;
          d.dispatchEvent(new Event('toggle'));
        });
      }
      list = field(c, 'Civilization_Religions');
      if (list?.querySelector('input, select')) break;
    }
    const input = list!.querySelector<HTMLInputElement>('input')!;
    expect(input.value).toBe('Protestantism');
    await pickOption(input, 'Fen Faith (this mod)');
    const saved = await savedComponent<TweakComponent>(saveProject, 'America changes');
    expect(saved.lists?.Civilization_Religions).toEqual({ added: [{ ReligionType: 'RELIGION_FEN_FAITH' }], removed: [{ ReligionType: 'RELIGION_PROTESTANTISM' }] });
  });

  it('Undo of a change of kind puts back only what it took out', async () => {
    const w: GreatWorkComponent = { ...newGreatWork('Shard'), columns: { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_MEDIEVAL' } };
    const { c, saveProject } = await mountOn([w], 'Shard');
    await click(radios(c)[0]!);
    // A later edit: "Found only by archaeologists" set on the writing.
    await chooseOption(field(c, 'ArchaeologyOnly')!.querySelector('select')!, '1');
    await click(buttonByText(field(c, 'GreatWorkClassType')!, 'Undo: put back artifact')!);
    const saved = await savedComponent<GreatWorkComponent>(saveProject, 'Shard');
    // Its kind, dig site and era come back; the later edit stays (validation then says an artifact never reads it).
    expect(saved.columns).toEqual({ GreatWorkClassType: 'GREAT_WORK_ARTIFACT', ArtifactClassType: 'ARTIFACT_RAZED_CITY', EraType: 'ERA_MEDIEVAL', ArchaeologyOnly: 1 });
  });
});

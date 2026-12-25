// @vitest-environment jsdom
/** "Music during play" in the editors: a new civilization's box, which follows Looks like, and a change's. */
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { newCivilization, newTweak } from '../src/core/factory';
import type { CivilizationComponent } from '../src/core/types';
import { field, mountOn, pickOption, savedComponent } from './support/clonedEditor';
import { chooseOption, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

function civ(like: string, tag?: string): CivilizationComponent {
  const c = newCivilization('Atlantis');
  c.ext.borrowArtFromCiv = like;
  if (tag !== undefined) c.columns = { ...c.columns, SoundtrackTag: tag };
  return c;
}
describe('the box of a new civilization', () => {
  it('follows Looks like until another is chosen', async () => {
    const { c: page, saveProject } = await mountOn([civ('CIVILIZATION_BABYLON')], 'Atlantis');
    const select = () => field(page, 'SoundtrackTag')!.querySelector('select')!;
    expect(select().selectedOptions[0]!.textContent).toBe('Follows Looks like: Middle Eastern and African (as Arabia, Egypt and the Zulus)');
    await chooseOption(select(), 'NONE');
    expect((await savedComponent<CivilizationComponent>(saveProject, 'Atlantis')).columns.SoundtrackTag).toBe('NONE');
    await chooseOption(select(), '');
    expect((await savedComponent<CivilizationComponent>(saveProject, 'Atlantis')).columns).not.toHaveProperty('SoundtrackTag');
  });

  it('shows an older project’s “Russia” as the set it is', async () => {
    const { c: page } = await mountOn([civ('CIVILIZATION_CHINA', 'Russia')], 'Atlantis');
    expect(field(page, 'SoundtrackTag')!.querySelector('select')!.value).toBe('ENGLAND');
    expect(page.querySelector('.editor')!.textContent).not.toContain('Other settings');
  });
});

describe('the leader’s music box', () => {
  it('follows the leader’s scene until another is chosen, and says which mood it is for', async () => {
    const c = civ('CIVILIZATION_BABYLON');
    c.assets = { ...c.assets, peaceMusic: 'own' };
    const { c: page, saveProject } = await mountOn([c], 'Atlantis');
    const box = () => field(page, 'ext.leaderMusic')!;
    const FOLLOWS = 'Follows the leader’s scene: Babylon (Nebuchadnezzar II)';
    const input = () => box().querySelector('input')!;
    expect(input().value || input().placeholder).toBe(FOLLOWS);
    expect(box().textContent).toContain('This choice plays only at war. At peace its own recordings below play.');
    await pickOption(input(), 'Poland (Casimir III)');
    expect((await savedComponent<CivilizationComponent>(saveProject, 'Atlantis')).ext.leaderMusic).toBe('LEADER_CASIMIR');
    await act(async () => input().blur());
    await pickOption(input(), FOLLOWS);
    expect((await savedComponent<CivilizationComponent>(saveProject, 'Atlantis')).ext).not.toHaveProperty('leaderMusic');
  });
});

describe('the box of a change to a game civilization', () => {
  const keeps = async (existing: string) => {
    const c = newTweak('Its changes');
    c.area = 'civilization';
    c.row = { existing };
    const { c: page } = await mountOn([c], 'Its changes');
    return field(page, 'SoundtrackTag')!.querySelector('select')!.selectedOptions[0]!.textContent;
  };

  it('says the game’s own music is kept while blank', async () => {
    expect(await keeps('CIVILIZATION_ENGLAND')).toBe('Keep (its own music)');
    expect(await keeps('CIVILIZATION_POLYNESIA')).toBe('Keep (Native American (as the Aztecs, the Inca and Polynesia))');
  });
});

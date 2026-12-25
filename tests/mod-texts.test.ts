/**
 * The sentences 5CAM writes into a mod for a text left empty have the game's own form: its yields and terms with a capital,
 * as in the words they stand beside. The same said on 5CAM's own screens has small letters.
 */
import { describe, expect, it } from 'vitest';
import { newGoodyHut, newLeagueProject, newLeagueSession, newProcess, newProject, newResolution, newTweak, newVictoryAward } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { translationState } from '../src/core/languages';
import { resolutionDoesWords } from '../src/core/modTexts';
import { COMPONENT_DEFS } from '../src/core/registry';
import { EFFECT_COLUMNS } from '../src/core/schema/resolutions';
import { itemTranslatables } from '../src/core/translationTexts';
import type { ModComponent } from '../src/core/types';

const made = (...components: ModComponent[]) => {
  const p = newProject('Texts', 'T');
  p.components.push(...components);
  const g = generateMod(p);
  const xml = g.files.find((f) => f.path.endsWith('GameText.xml'))?.content ?? '';
  return { texts: [...xml.matchAll(/<Text>([^<]*)<\/Text>/g)].map((m) => m[1]!), explain: g.explain.flatMap((e) => e.details).join('\n') };
};
/** The game's own terms written small, as they stand in none of the game's texts of this kind. */
const SMALL = /\b(?:food|production|gold|science|culture|faith|happiness|tourism|influence is|golden ages?|world wonders?|natural wonders?|city-states?|delegates?|trade routes?|victory points|holy city|civilizations?)\b/;
/** The game's own words, small letters and all: a list of cities, and what each project's city focus says. */
const GAMES_OWN = /city production list|each civilization receives rewards based on/g;
const set = <T extends ModComponent>(c: T, columns: Record<string, number>): T => ({ ...c, columns: { ...c.columns, ...columns } });

describe('what 5CAM writes into a mod', () => {
  it('has the game’s form whatever the kind, nothing typed in it', () => {
    const all = Object.entries(COMPONENT_DEFS).filter(([k]) => k !== 'tweak').map(([, d]) => d.create() as ModComponent);
    const everything = [
      ...all,
      set(newGoodyHut('Purse'), { Gold: 20, Culture: 5, Faith: 7, ProphetPercent: 10, PantheonFaith: 1, NumGoldRandRolls: 2, GoldRandAmount: 10 }),
      set(newGoodyHut('Loss'), { Gold: -20 }),
      ...EFFECT_COLUMNS.filter((c) => c !== 'LeagueProjectEnabled').flatMap((c) => [2, -2].map((n) => set(newResolution(`Res ${c} ${n < 0 ? 'less' : 'more'}`), { [c]: n }))),
      newLeagueProject('Tower'), newLeagueSession('Summit'), newProcess('Harvest'), newVictoryAward('Ten'),
      { ...newTweak('Wealth'), area: 'process', row: { existing: 'PROCESS_WEALTH' }, lists: { Process_ProductionYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 40 }] } } } as ModComponent,
      { ...newTweak('Tax'), area: 'resolution', row: { existing: 'RESOLUTION_STANDING_ARMY_TAX' }, columns: { UnitMaintenanceGoldPercent: 50 } } as ModComponent,
    ];
    const { texts } = made(...everything);
    expect(texts.length).toBeGreaterThan(150);
    expect(texts.filter((t) => SMALL.test(t.replace(GAMES_OWN, '')))).toEqual([]);
    for (const t of [
      'Units cost 50% more Gold upkeep.',
      'Your empire has {1_Num} cities: {2_Num} Victory Points.',
      'You find 20 Culture in the ruins! You lose 20 Gold in the ruins!',
      'While a city works on it, the city builds nothing and turns 40% of its Production into Gold.',
    ]) expect(texts).toContain(t);
  });

  it('names each thing a resolution changes as the game does', () => {
    const says = (column: string, n: number) => resolutionDoesWords((c) => (c === column ? n : undefined)).join(' ');
    expect(says('CulturePerWonder', 3)).toBe('Each World Wonder gives +3 Culture to its city.');
    expect(says('CulturePerNaturalWonder', 5)).toBe('Each worked Natural Wonder gives +5 Culture.');
    expect(says('OneTimeGoldPercent', -20)).toBe('Every member’s Gold changes once by -20%.');
    expect(says('LandmarkCulture', 4)).toBe('Landmarks give +4 more Culture when worked.');
    expect(says('EmbargoCityStates', 1)).toBe('No Trade Routes can be made with City-States.');
    expect(says('NoResourceHappiness', 1)).toBe('The chosen luxury gives no Happiness.');
    expect(says('VotesForFollowingIdeology', 1)).toBe('Civilizations following the chosen Ideology get +1 Delegate.');
  });

  it('asks nobody to look at a translation again for a capital, only for other words', () => {
    const award = newVictoryAward('Ten');
    const p = newProject('Texts', 'T');
    p.components.push(award);
    const text = () => itemTranslatables(award, generateMod(p))!.find((t) => /^Your empire has/.test(t.of))!;
    const made060 = 'Your empire has {1_Num} cities: {2_Num} victory points.';
    const state = (of: string) => translationState([{ key: text().keys[0]!, of, words: { fr_FR: 'Votre empire a {1_Num} villes : {2_Num} points.' } }], [text()]).changed;
    expect(text().of).toBe('Your empire has {1_Num} cities: {2_Num} Victory Points.');
    expect(state(made060)).toEqual([]);
    expect(state('Your empire has {1_Num} towns: {2_Num} victory points.')).toHaveLength(1);
  });

  it('is said with small letters on 5CAM’s own screens', () => {
    const { texts, explain } = made(newProcess('Harvest'));
    expect(texts).toContain('While a city works on it, the city builds nothing and turns 25% of its Production into Gold.');
    expect(explain).toContain('turns 25% of its production into gold.');
  });

  it('stands in quotation marks where “What this mod does” gives it', () => {
    const { texts, explain } = made(newResolution('Arts'));
    expect(texts).toContain('Each World Wonder gives +3 Culture to its city.');
    expect(explain).toContain('Its tooltip, written from its effects: “Each World Wonder gives +3 Culture to its city.”');
  });
});

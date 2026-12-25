/**
 * The sentences 5CAM writes into the mod itself, for a text its author left empty: what the game shows as a tooltip, a
 * message or an announcement. They follow the game's own form, checked against its texts: the yields and its own terms with
 * a capital ("+3 Culture", "Gold upkeep", "Each World Wonder"), as the mod's words stand beside the game's. The words of
 * 5CAM's screens are elsewhere, with small letters in a sentence (vocabulary.ts); tests/mod-texts.test.ts holds both.
 * Browser-safe, no React.
 */

import { num, set } from './cells';
import { plural, withArticle, withoutArticle, withThe } from './format';
import type { ItemView } from './itemView';
import { processSentence } from './schema/processes';
import { effectOn } from './schema/resolutions';
import { UNIT_CLASSES } from './schema/tableFields/choices';
import type { ChildRow } from './types';
import { randomGold } from './validate/ruinAndWonderRules';
import { yes } from './schema/fixedLists';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const delegates = (n: number) => `${signed(n)} ${Math.abs(n) === 1 ? 'Delegate' : 'Delegates'}`;
/** "25% faster", or "25% slower" for a number below 0. */
const percent = (n: number, above: string, below: string) => `${Math.abs(n)}% ${n > 0 ? above : below}`;

/**
 * What a resolution does, said from its numbers: one sentence per effect, for its tooltip (the game's own help text
 * states its old numbers, so a change to them writes this instead). `projectName` names the project it
 * starts. Empty when it does nothing.
 */
export function resolutionDoesWords(value: (column: string) => unknown, projectName?: (type: string) => string): string[] {
  const out: string[] = [];
  const n = (column: string) => Number(value(column) ?? 0) || 0;
  const on = (column: string) => effectOn(value(column));
  if (n('OneTimeGold')) out.push(`Every member ${n('OneTimeGold') < 0 ? `loses ${-n('OneTimeGold')}` : `gets ${signed(n('OneTimeGold'))}`} Gold once.`);
  if (n('OneTimeGoldPercent')) out.push(`Every member’s Gold changes once by ${signed(n('OneTimeGoldPercent'))}%.`);
  if (on('RaiseCityStateInfluenceToNeutral')) out.push('Influence below neutral with member City-States is raised to neutral, once.');
  if (n('UnitMaintenanceGoldPercent')) out.push(`Units cost ${percent(n('UnitMaintenanceGoldPercent'), 'more', 'less')} Gold upkeep.`);
  if (n('MemberDiscoveredTechMod')) out.push(`Technologies another member already knows are researched ${percent(n('MemberDiscoveredTechMod'), 'faster', 'slower')}.`);
  if (n('CulturePerWonder')) out.push(`Each World Wonder gives ${signed(n('CulturePerWonder'))} Culture to its city.`);
  if (n('CulturePerNaturalWonder')) out.push(`Each worked Natural Wonder gives ${signed(n('CulturePerNaturalWonder'))} Culture.`);
  if (n('GreatPersonTileImprovementCulture')) out.push(`Great Person improvements give ${signed(n('GreatPersonTileImprovementCulture'))} Culture when worked.`);
  if (n('LandmarkCulture')) out.push(`Landmarks give ${n('LandmarkCulture') < 0 ? `${-n('LandmarkCulture')} less` : `${signed(n('LandmarkCulture'))} more`} Culture when worked.`);
  if (n('ArtsyGreatPersonRateMod')) out.push(`Great Writers, Artists and Musicians are born ${percent(n('ArtsyGreatPersonRateMod'), 'faster', 'slower')}.`);
  if (n('ScienceyGreatPersonRateMod')) out.push(`Great Scientists, Engineers and Merchants are born ${percent(n('ScienceyGreatPersonRateMod'), 'faster', 'slower')}.`);
  if (n('GoldPerTurn')) out.push(`Every member ${n('GoldPerTurn') < 0 ? `loses ${-n('GoldPerTurn')}` : `gets ${signed(n('GoldPerTurn'))}`} Gold each turn.`);
  if (on('EmbargoCityStates')) out.push('No Trade Routes can be made with City-States.');
  if (on('NoTrainingNuclearWeapons')) out.push('No one can build nuclear weapons.');
  if (on('EmbargoPlayer')) out.push('No Trade Routes can be made with the chosen Civilization.');
  if (on('NoResourceHappiness')) out.push('The chosen luxury gives no Happiness.');
  if (n('ResourceQuantity')) out.push(`Every member gets ${n('ResourceQuantity')} of the chosen luxury.`);
  if (n('VotesForFollowingReligion')) out.push(`Civilizations whose cities mostly follow the chosen religion get ${delegates(n('VotesForFollowingReligion'))}.`);
  if (n('HolyCityTourism')) out.push(`The chosen religion’s Holy City gets ${signed(n('HolyCityTourism'))}% Tourism.`);
  if (n('ReligionSpreadStrengthMod')) out.push(`The chosen religion spreads ${percent(n('ReligionSpreadStrengthMod'), 'more strongly', 'more weakly')}.`);
  if (n('VotesForFollowingIdeology')) out.push(`Civilizations following the chosen Ideology get ${delegates(n('VotesForFollowingIdeology'))}.`);
  if (n('OtherIdeologyRebellionMod')) out.push(`Civilizations with another Ideology feel ${Math.abs(n('OtherIdeologyRebellionMod'))} ${n('OtherIdeologyRebellionMod') > 0 ? 'more' : 'less'} pressure from the chosen one in their public opinion.`);
  const project = value('LeagueProjectEnabled');
  if (typeof project === 'string' && project) out.push(`Begins the ${projectName ? projectName(project) : project} project.`);
  return out;
}

/** The tooltip written for a resolution from its effects (its own help text, if any, wins). `nameOf` names a project or a technology. */
export function resolutionHelpText(value: (column: string) => unknown, nameOf?: (type: string) => string): string {
  const does = resolutionDoesWords(value, nameOf);
  const tech = value('TechPrereqAnyMember');
  return [...does, ...(typeof tech === 'string' && tech ? [`Can be proposed once any member knows ${nameOf ? nameOf(tech) : 'the technology it needs'}.`] : [])].join(' ') || 'It has no effect.';
}

/** A city focus's tooltip when it has none of its own. */
export const processHelpText = (yields: readonly ChildRow[]): string => processSentence(yields, (name) => name);

/** A World Congress project's words when finished, as the game's own projects'. */
export const projectDoneText = (name: string): string => `${withThe(name, 'The')} has been completed.`;
/** The tooltip of the city focus that builds a World Congress project: how to take part, as the game's own projects' do. */
export const projectFocusText = (name: string): string =>
  `Contribute this city's Production to the ${withoutArticle(name)} project. When it is complete, each civilization receives rewards based on how much it contributed.`;
/** The tooltip of the resolution that starts one, in the game's own sentences for its projects. */
export const projectStartText = (name: string): string =>
  `Begins the ${withoutArticle(name)} project. Once underway, Civilizations can contribute Production towards its completion by selecting it in the city production list. When complete, Civilizations receive bonuses based on how much they contributed.`;

/** A special session's announcement from what it sets: how often the Congress meets and its delegates. */
export function sessionWords(name: string, value: (column: string) => unknown): string {
  const n = (c: string) => Number(value(c) ?? 0) || 0;
  const un = value('UnitedNations') === 1 || value('UnitedNations') === true || value('UnitedNations') === '1';
  const turns = n('TurnsBetweenSessions');
  return `${name}: ${un ? 'the World Congress is now the United Nations. From now on it' : 'from now on the World Congress'} meets every ${turns === 1 ? 'turn' : `${turns} turns`}. Each Civilization has ${plural(n('CivDelegates'), 'Delegate', 'Delegates')}, the host has ${n('HostDelegates')} more, and each City-State ally gives ${n('CityStateDelegates')}.`;
}

/** A victory points award's message: what was reached and the points ({1} and {2} are the numbers the game fills in: the cities, or the city size). */
export function awardMessage(who: string, cities: number, size: number): string {
  const reached = cities > 0 && size > 0 ? 'has reached {1_Num}' : cities > 0 ? `has {1_Num} ${cities === 1 ? 'city' : 'cities'}` : 'has a city of size {1_Num}';
  return `${who} ${reached}: {2_Num} Victory Points.`;
}

/**
 * The message a new reward gets when its words are left blank: a sentence for each thing it gives, amounts and all
 * ("You find 20 Culture in the ruins!"), worked out again whenever what it gives changes, so a number is never left
 * behind. `ownName` gives this mod's own unit its name.
 */
export function defaultRewardMessage(v: ItemView, ownName: (type: string) => string | undefined = () => undefined): string {
  const n = (c: string) => num(v.get(c));
  const gold = n('Gold');
  const random = randomGold(v);
  const found = [
    ...(gold > 0 || random > 0 ? [random > 0 ? `${gold} to ${gold + random} Gold` : `${gold} Gold`] : []),
    ...(n('Culture') > 0 ? [`${n('Culture')} Culture`] : []),
    ...(n('Faith') > 0 ? [`${n('Faith')} Faith`] : []),
    ...(yes(v.get('PantheonFaith')) ? ['Faith for a Pantheon'] : []),
    ...(n('ProphetPercent') > 0 ? ['Faith towards your next Great Prophet'] : []),
  ];
  const unit = v.get('UnitClass');
  const unitName = set(unit) ? (ownName(unit) ?? UNIT_CLASSES.options?.find((o) => o.value === unit)?.label) : undefined;
  const said = [
    ...(found.length > 0 ? [`You find ${inWords(found)} in the ruins!`] : []),
    ...(gold < 0 && random === 0 ? [`You lose ${-gold} Gold in the ruins!`] : []),
    ...(n('Population') > 0 ? [`People from the ruins join your city: ${n('Population')} more population.`] : []),
    ...(n('MapRange') > 0 ? ['A map in the ruins shows the land nearby.'] : []),
    ...(n('RevealNearbyBarbariansRange') > 0 ? ['The ruins show where barbarians camp nearby.'] : []),
    ...(yes(v.get('RevealUnknownResource')) ? ['The ruins show where a hidden resource lies.'] : []),
    ...(yes(v.get('Tech')) ? ['Writings in the ruins teach you a technology!'] : []),
    ...(n('Experience') > 0 ? [`Your unit learns from the ruins and gains ${n('Experience')} experience.`] : []),
    ...(n('Healing') > 0 ? [`Your unit rests in the ruins and heals ${n('Healing')} hit points.`] : []),
    ...(yes(v.get('UpgradeUnit')) ? ['Weapons in the ruins upgrade your unit!'] : []),
    ...(set(unit) ? [`${unitName ? cap(withArticle(unitName)) : 'A unit'} in the ruins joins you!`] : []),
    ...(set(v.get('BarbarianUnitClass')) && n('MinBarbarians') > 0 ? ['Barbarians were hiding in the ruins!'] : []),
  ];
  return said.length > 0 ? said.join(' ') : 'You find the ruins empty.';
}

const cap = (words: string) => words[0]!.toUpperCase() + words.slice(1);
const inWords = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

/** Civilization validation. */

import { notAddedWords, setByOtherMod } from './otherMods';
import type { CivilizationComponent } from '../types';
import { componentChecks, type V } from './shared';
import { checkMusic } from './civilizationMusic';
import { LEADER_MUSIC_CHOICES } from '../civilizationMusic';
import { CIV_BY_TYPE } from '../schema/catalog';
import { DB_CIVILIZATIONS, DB_TRAITS_COLUMNS } from '../schema/civ5db.generated';
import { baseLeaderRange, CITY_LOOK_COLUMNS, cityLookOf, PERSONALITY_FIELDS } from '../schema/civ5data';
import { columnLabel } from '../schema/tableFields';
import { fieldLabel } from '../schema/fieldLabels';
import { civNames, civStartBias, nameKeyNumbers } from '../schema/civilizationLists';
import { quotedName } from '../format';

const TRAITS_COLUMN_SET = new Set(DB_TRAITS_COLUMNS);
const LEADER_TYPES = new Set(DB_CIVILIZATIONS.map((c) => c.leader));

export function validateCivilization(v: V, c: CivilizationComponent): void {
  const { checkPackage } = v;
  const checks = componentChecks(v, c);
  const { err, warn, checkAsset, checkPicture, checkColumns, todo } = checks;
  if (!c.ext.leader.name.trim()) {
    err(`the civilization needs a leader name.`, 'ext.leader.name');
  }
  // How many city and spy names it has, and its ability's free unit with its technology: rules of the game rows, in ./itemRules.
  // A repeated city or spy name is dead weight: the game hands each name out
  // once, so the list is shorter than it looks.
  // (The same name twice is one row of its list since format 8; this catches the same name in other capitals.)
  for (const [list, field, noun] of [
    [civNames(c, 'Civilization_CityNames'), 'Civilization_CityNames', 'city'],
    [civNames(c, 'Civilization_SpyNames'), 'Civilization_SpyNames', 'spy'],
  ] as const) {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const n of list) {
      const key = n.trim().toLowerCase();
      if (!key) continue;
      if (seen.has(key)) repeated.add(n.trim());
      seen.add(key);
    }
    if (repeated.size > 0) {
      warn(`the ${noun} name${repeated.size === 1 ? '' : 's'} ${[...repeated].map(quotedName).join(', ')} ${repeated.size === 1 ? 'is' : 'are'} listed more than once; the game uses each name once. Remove the repeats.`, field);
    }
  }
  // Each name's text key is numbered (ChildRowsEdit.keyNumbers): two names on one number would write one key twice,
  // which the game refuses with the whole text file. Only a hand edit makes that.
  for (const [table, noun] of [
    ['Civilization_CityNames', 'city'],
    ['Civilization_SpyNames', 'spy'],
  ] as const) {
    const numbers = nameKeyNumbers(civNames(c, table), c.lists?.[table]);
    if (numbers.some((n) => !Number.isInteger(n) || n < 0) || new Set(numbers).size < numbers.length) {
      err(`the hidden numbers 5CAM gives its ${noun} names are damaged, because the project file was changed outside 5CAM, and the game would drop all of the mod’s text. Add a name to the list or remove one, and 5CAM numbers them again.`, table);
    }
  }
  // Its leader's personality: base leaders use 1 to 9 (each box's own range: DB_LEADER_RANGES, and outside it a warning,
  // ./leaderRangeRules.ts), and the game adds a small random swing; values outside 1 to
  // 12 (or fractions, which the integer columns cannot hold) make the AI behave unpredictably. A new leader's boxes
  // start at 1 (the game's own leaders' 0 is the barbarians' and city-states'). Any other leader setting is a column
  // of its row, checked as every column is.
  for (const [column, value] of Object.entries(c.ext.leader.columns ?? {})) {
    const field = PERSONALITY_FIELDS.find((p) => p.column === column);
    if (!field) continue;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 12) {
      const used = baseLeaderRange('Leaders', column);
      err(`the personality value “${field.label}” must be a whole number from 1 to 12${used ? ` (the game’s own leaders use ${used.min} to ${used.max})` : ''}, but it is ${String(value)}.`, `Leaders.${column}`);
    }
  }
  checkColumns(Object.fromEntries(Object.entries(c.ext.leader.columns ?? {}).filter(([column]) => !PERSONALITY_FIELDS.some((p) => p.column === column))), 'Leaders', true, 'Leaders.');
  if (!c.assets.icon) {
    todo(`it has no civilization icon, so a plain stand-in shows until you add one on Basics.`, 'assets.icon');
  }
  // "Looks like" (borrowArtFromCiv): empty on a new civilization until chosen;
  // the generator then uses Greece so the mod still loads.
  // Its city look is its ArtStyle columns, set together by one pick (format 10; a `cityLook` id until format 9).
  const lookSet = CITY_LOOK_COLUMNS.filter((col) => c.columns[col] !== undefined);
  if (lookSet.length > 0 && !cityLookOf(c.columns)) {
    err(`its city look (${CITY_LOOK_COLUMNS.map((col) => String(c.columns[col] ?? 'not set')).join(', ')}) is not one 5CAM knows. Choose one on Basics.`, 'cityLook');
  }
  if (!c.ext.borrowArtFromCiv) {
    todo(`choose what your civilization looks like on Basics (“Looks like”). Until then it looks like Greece.`, 'ext.borrowArtFromCiv');
  } else {
    const artSource = CIV_BY_TYPE.get(c.ext.borrowArtFromCiv);
    if (!artSource) {
      err(`“Looks like” is set to a civilization the game does not have (Modders: ${c.ext.borrowArtFromCiv}). Choose one on Basics.`, 'ext.borrowArtFromCiv');
    } else {
      checkPackage(c.id, c.name, `its looks (${artSource.label})`, artSource.requiresPackage, 'ext.borrowArtFromCiv', "it looks like Greece instead");
    }
  }
  // An empty leader scene follows "Looks like". Its leader's own picture wins over it, so it is not written then.
  if (c.ext.borrowSceneFromLeader && !c.ext.leader.assets.scene) {
    if (!LEADER_TYPES.has(c.ext.borrowSceneFromLeader)) {
      err(`“Use a different leader scene” is set to a leader the game does not have (Modders: ${c.ext.borrowSceneFromLeader}). Choose one on Basics, under “More pictures”.`, 'ext.borrowSceneFromLeader');
    } else {
      const sceneCiv = DB_CIVILIZATIONS.find((x) => x.leader === c.ext.borrowSceneFromLeader);
      checkPackage(c.id, c.name, `its leader scene (${sceneCiv?.label})`, sceneCiv?.requiresPackage ?? null, 'ext.borrowSceneFromLeader', "Alexander’s scene shows instead");
    }
  }
  checkMusic(v, c, checks);
  if (c.ext.leaderMusic && !LEADER_MUSIC_CHOICES.some((o) => o.value === c.ext.leaderMusic)) {
    err(`“Leader music” is set to a leader the game does not have (Modders: ${c.ext.leaderMusic}). Choose one on Basics, under “Sound”.`, 'ext.leaderMusic');
  }
  checkTraitColumns(v, c, checks);
  // Its ability's lists, its leader's goals and attitudes, its kinds of land and its religion are lists since format
  // 8: ./childRows checks their rows (a known type, a whole number, an attitude from 0 to 20, the same row twice).
  // The game's start placement reads one start bias per civilization, in this
  // order: along the coast, then along a river, then preferred regions, and
  // only then regions to avoid. A later one set beside an earlier one is
  // ignored. (From AssignStartingPlots.lua; to be confirmed in a game test.)
  const start = civStartBias(c);
  const priority = start.priority;
  const avoid = start.avoid;
  const firstBias = start.ocean ? 'a coastal start' : start.river ? 'a river start' : null;
  // The Starting spot tab offers one choice, so only an older project can set several.
  if (firstBias && (priority.length > 0 || avoid.length > 0)) {
    warn(`it asks for ${firstBias} and also for kinds of land; the game uses only the first, so the kinds of land are ignored. Pick one Start bias on the Starting place tab.`, 'Civilization_Start_Region_Priority');
  } else if (priority.length > 0 && avoid.length > 0) {
    warn(`it both prefers and avoids kinds of land; the game uses only the preferred ones, so the avoided ones are ignored. Pick one Start bias on the Starting place tab.`, 'Civilization_Start_Region_Avoid');
  }
  // Its own row's other columns: written by the companion SQL file.
  checkColumns(Object.fromEntries(Object.entries(c.columns).filter(([col]) => !(CITY_LOOK_COLUMNS as readonly string[]).includes(col))), 'Civilizations', false);
  checkAsset(c.assets.icon, 'civilization icon', 'assets.icon');
  checkAsset(c.assets.alphaIcon, 'symbol', 'assets.alphaIcon');
  checkAsset(c.ext.leader.assets.icon, 'leader portrait', 'ext.leader.assets.icon');
  // Its full pictures (art/pictures.ts), each named by its box's words.
  const box = (key: string) => fieldLabel('civilization', key)?.label ?? key;
  checkPicture(c.assets, 'dawnOfMan', box('assets.dawnOfMan'), 'assets.dawnOfMan');
  checkPicture(c.assets, 'map', box('assets.map'), 'assets.map');
  checkPicture(c.ext.leader.assets, 'scene', box('ext.leader.assets.scene'), 'ext.leader.assets.scene');
}

/** Columns the generator writes for the ability itself, from its name and description. */
const TRAIT_WRITTEN = new Set(['ID', 'Type', 'Description', 'ShortDescription']);

/**
 * The ability's own settings (`ext.ability.columns`, the Traits columns): each must be a column of the game's table (one
 * bad column makes the game discard the whole XML file), and its value passes the one column check, as a change to a game
 * ability's does. A problem about a column has the column as its field key, so "Go to" lands on its box.
 */
function checkTraitColumns(v: V, c: CivilizationComponent, checks: ReturnType<typeof componentChecks>): void {
  const { err, checkColumnValue } = checks;
  for (const [column, value] of Object.entries(c.ext.ability.columns)) {
    if (!TRAITS_COLUMN_SET.has(column)) {
      // A column another mod adds (validate/otherMods.ts).
      if (setByOtherMod(v.project, c, 'Traits', column)) continue;
      err(`its unique ability has a setting the game does not have (Modders: ${column}); the game would ignore the whole file. Remove it under Rarely used.${notAddedWords(v.project)}`, 'ext.ability.columns');
    } else if (TRAIT_WRITTEN.has(column)) {
      err(`its unique ability sets a value 5CAM writes itself from the ability’s name and description (Modders: ${column}). Remove it under Rarely used.`, 'ext.ability.columns');
    } else if (value === '') {
      err(`“${columnLabel('Traits', column)}” (Modders: ${column}) was added but has no value. Type a value or remove it.`, column);
    } else {
      checkColumnValue('Traits', column, value, column);
    }
  }
}

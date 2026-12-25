/**
 * The GoodyHuts table's friendly fields: an ancient ruin reward, new or one of the game's
 * 20. Every hint is from the game's code (docs/reference/game-code/ruins-victories-congress.md Part B: CvPlayer::
 * canReceiveGoody decides whether a reward is possible, receiveGoody gives it, GoodyHutPopup.lua shows it); every
 * example it gives is in CITED. Three tabs besides Basics: what it gives, the unit that finds it, and barbarians.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { f, n, pick } from './build';
import { GIVEN_UNIT_CLASSES, UNIT_CLASSES } from './choices';

/** The editor's tab ids, in order. */
const GOODY_HUT_TABS = { basics: 'basics', gives: 'gives', unit: 'unit', barbarians: 'barbarians' } as const;

/**
 * The game's four rewards whose message shows the amount given (GoodyHutPopup.lua names them: Gold, Culture and the
 * two faith rewards); every other reward's message, this mod's included, shows its words alone.
 */
export const GOODY_AMOUNT_SHOWN = ['GOODY_GOLD', 'GOODY_CULTURE', 'GOODY_PANTHEON_FAITH', 'GOODY_PROPHET_FAITH'] as const;

/**
 * The game's rewards outside the four whose message is one of the four's text (the Gold reward's, with a gap for the
 * amount): put on a difficulty level with that text, their message shows the gap unfilled (GoodyHutPopup.lua fills it for
 * the four by name only). Checked against GoodyHuts.csv by tests/combat-types-ruins-wonders.test.ts.
 */
export const GOODY_SHARED_TEXT: Readonly<Record<string, (typeof GOODY_AMOUNT_SHOWN)[number]>> = {
  GOODY_LOW_GOLD: 'GOODY_GOLD',
  GOODY_HIGH_GOLD: 'GOODY_GOLD',
};

/** What each of the four rewards' own message counts (its gap is filled with gold, else culture, else faith given). */
export const GOODY_TEXT_KIND: Readonly<Record<(typeof GOODY_AMOUNT_SHOWN)[number], 'gold' | 'culture' | 'faith'>> = {
  GOODY_GOLD: 'gold',
  GOODY_CULTURE: 'culture',
  GOODY_PANTHEON_FAITH: 'faith',
  GOODY_PROPHET_FAITH: 'faith',
};

/** The two rewards that skip every later check, in the words the boxes and checks use (CvPlayer::canReceiveGoody). */
export const GOODY_SKIPS_WORDS =
  'the game decides whether it can be given by this alone and skips every later check of the reward (whether a unit, a city or barbarians are allowed)';

/** CvPlayer.cpp 5601-5634, 5971-5993, 6002-6063: each range walks every tile of a square (2 x range + 1) wide, on the map or
 * off it, so 100000 is 40 billion steps and the game hangs. 200 is wider than any map (Huge: 128 by 80). */
const RANGE_LIMIT = { max: 200, limitWhy: 'the game looks at every tile that near, on the map or off it, and a huge number makes it hang' };
/** A chance rolled against 100: more is no more. */
const CHANCE = { max: 100, limitWhy: 'at 100 it always happens' };

export const GOODY_HUTS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'ChooseDescription'],
  hidden: [{ column: 'Sound', reason: 'Nothing known in the game reads this sound, so a new reward keeps the one of the reward it is based on.' }],
  tabs: [
    { id: GOODY_HUT_TABS.basics, label: TAB_NAMES.basics },
    { id: GOODY_HUT_TABS.gives, label: TAB_NAMES.gives },
    { id: GOODY_HUT_TABS.unit, label: 'The unit that finds it' },
    { id: GOODY_HUT_TABS.barbarians, label: 'Barbarians' },
  ],
  groups: [
    {
      id: 'gold',
      label: 'Gold',
      tab: GOODY_HUT_TABS.gives,
      fold: 'open',
      intro:
        'Gold given: the fixed amount, plus one random amount multiplied by a number. Game speed does not change it.\nThe game’s gold reward: 50, plus 5 times a random 0 to 10 (50, 55, 60 and so on up to 100, each as likely).',
      numbers: [
        n('Gold', 'Fixed gold', 'Given every time. Below 0 takes gold away (the message still says it was received). The game’s gold reward: 50.'),
        n('NumGoldRandRolls', 'Random gold: multiplied by', 'One random amount is drawn and multiplied by this. 0: no random gold. The game’s gold reward: 5.', 0),
        { ...n('GoldRandAmount', 'Random gold: an amount below', '11 gives 0 to 10, which is multiplied by the number above.\nThe amount is random. The game’s gold reward has 11.', 0), max: 65535, limitWhy: /* CvRandom.cpp 115-121: a 16-bit draw, so 65536 draws below 0 */ 'the game draws random numbers no higher than that, and a larger one starts again from 0' },
      ],
    },
    {
      id: 'empire',
      label: 'Culture, faith and population',
      tab: GOODY_HUT_TABS.gives,
      fold: 'open',
      numbers: [
        n('Culture', 'Culture', 'Culture towards policies, changed by game speed (Marathon gives more). The game’s culture reward: 20.', 0),
        n('Faith', 'Faith', 'Faith, changed by game speed. No reward of the game gives a fixed amount of faith. It works the same as culture.', 0),
        n(
          'Population',
          'Population',
          'Extra citizens in the city nearest the ruin.\nNot given before the player has a city, or while the empire is unhappy. The game’s Population reward: 1.',
          0
        ),
      ],
    },
    {
      id: 'religion',
      label: 'Faith for a religion',
      tab: GOODY_HUT_TABS.gives,
      intro: `Given only after turn 20.\nWith either of these, ${GOODY_SKIPS_WORDS}: give such a reward nothing else.`,
      numbers: [
        n(
          'ProphetPercent',
          'Faith towards a Great Prophet (%)',
          'This share of what the next Great Prophet costs. Only for a player with a pantheon and no religion. The game: 33.',
          0
        ),
      ],
      flags: [
        f(
          'PantheonFaith',
          'Faith for a pantheon',
          'Enough faith to found a pantheon at once. Only for a player with no pantheon and no religion.\nThe game’s “Faith for a pantheon” reward has it.'
        ),
      ],
    },
    {
      id: 'map',
      label: 'Showing the map',
      tab: GOODY_HUT_TABS.gives,
      intro: 'The game’s map reward: a far spot up to 4 tiles away, and every tile up to 4 tiles around it shown with an 80% chance each.',
      numbers: [
        { ...n('MapOffset', 'Map: how far away the middle', 'The middle of the area shown is a tile not yet seen, up to this many tiles from the ruin. The game’s map reward: 4.', 0), ...RANGE_LIMIT },
        { ...n('MapRange', 'Map: how far around the middle', 'Tiles up to this far from the middle may be shown. 0: no map at all. The game’s map reward: 4.', 0), ...RANGE_LIMIT },
        { ...n('MapProb', 'Map: chance for each tile (%)', 'Each tile in the area is shown with this chance. The game’s map reward: 80.', 0), ...CHANCE },
        { ...n(
          'RevealNearbyBarbariansRange',
          'Shows barbarian camps up to this far',
          'In tiles, if at least 2 camps are that near. The game’s reward: 10.\nWith fewer camps there, the reward is not given.',
          0
        ), ...RANGE_LIMIT },
      ],
      flags: [
        f(
          'RevealUnknownResource',
          'Shows a hidden resource',
          'One within 10 tiles of the capital. If there is none, the reward gives nothing.\nIt is a resource the player cannot see yet, and never a bonus one. The game takes those revealed by the cheapest technology, and of those the first it finds. Needs a capital. The game does not check first that there is one that near.'
        ),
      ],
    },
    {
      id: 'tech',
      label: 'A technology',
      tab: GOODY_HUT_TABS.gives,
      flags: [
        f(
          'Tech',
          'A free technology',
          'Only one marked “Ancient ruins can give it” that the player can research now.\nIt is picked at random among them (only the 12 Ancient-era technologies of the game). It cannot be traded.'
        ),
      ],
    },
    {
      id: 'unit',
      label: 'The unit that finds it',
      tab: GOODY_HUT_TABS.unit,
      fold: 'open',
      numbers: [
        n(
          'Experience',
          'Experience for the unit',
          'Not in the first 10 turns. The game’s reward: 9.\nNot given to a unit that can take no promotion (a unit of no combat type, or one whose type has none).',
          0
        ),
        n('Healing', 'Heals the unit by', 'Hit points healed. The game’s reward: 100 (all of them).', 0),
        {
          ...n(
            'DamagePrereq',
            'Only for a unit hurt at least (%)',
            'Only a unit that has lost at least this share of its hit points. 0: any unit. The game’s healing reward: 60.',
            0
          ),
          // CvPlayer.cpp 5551-5557.
          max: 99,
          limitWhy: 'a unit that has lost all of its hit points is gone, so the reward would never be given',
        },
      ],
      texts: [
        pick(
          'UnitClass',
          'A free unit',
          'The player’s own unit of this kind. No fighting unit before turn 20 or in multiplayer.\nIt appears at the ruin, as the unique unit of a civilization that has one. A Scout counts as a fighting unit. A Worker comes only once the player knows a technology that lets it build something, and not past the most workers allowed; a unit that founds cities never comes to a civilization that cannot annex cities (Venice) or to a player in a One-City Challenge.',
          GIVEN_UNIT_CLASSES,
          'None: it gives no unit'
        ),
      ],
      flags: [
        f(
          'UpgradeUnit',
          'Upgrades the unit',
          'Into its “Ancient ruin upgrade”, once for each unit: a Warrior becomes a Spearman.'
        ),
      ],
    },
    {
      id: 'barbarians',
      label: 'Barbarians',
      tab: GOODY_HUT_TABS.barbarians,
      fold: 'open',
      intro:
        'Barbarians that appear around the ruin. Not given with barbarians switched off, before the player has a city, or within 7 tiles of a player’s only city.\nThe game’s “a few barbarians”: at least 1 Warrior.',
      numbers: [
        n('MinBarbarians', 'At least this many barbarians', '0: none at all, whatever the chance below. The game’s rewards: 1 and 2.\nThe game keeps placing them round the ruin until there are this many.', 0),
        { ...n('BarbarianUnitProb', 'Chance of a barbarian on each free tile (%)', 'More follow until the number above is reached. The game’s rewards: 0. The free tiles are those round the ruin.', 0), ...CHANCE },
      ],
      texts: [pick('BarbarianUnitClass', 'Barbarian unit', 'The kind of barbarian unit that appears. The game’s rewards: a Warrior.', UNIT_CLASSES, 'None: no barbarians')],
      flags: [
        f(
          'Bad',
          'A bad outcome',
          'Does nothing by itself: units that are safe from bad ruins do not get this reward.\nNor is it given when no unit enters the ruin. The game’s barbarian rewards have it.'
        ),
      ],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
const g = (type: string, column: string, value: string | number): CitedValue => ({ table: 'GoodyHuts', type, column, value });
export const CITED: CitedValue[] = [
  g('GOODY_GOLD', 'Gold', 50),
  g('GOODY_GOLD', 'NumGoldRandRolls', 5),
  g('GOODY_GOLD', 'GoldRandAmount', 11),
  g('GOODY_CULTURE', 'Culture', 20),
  g('GOODY_POPULATION', 'Population', 1),
  g('GOODY_PROPHET_FAITH', 'ProphetPercent', 33),
  g('GOODY_PANTHEON_FAITH', 'PantheonFaith', 1),
  g('GOODY_MAP', 'MapOffset', 4),
  g('GOODY_MAP', 'MapRange', 4),
  g('GOODY_MAP', 'MapProb', 80),
  g('GOODY_REVEAL_NEARBY_BARBS', 'RevealNearbyBarbariansRange', 10),
  g('GOODY_EXPERIENCE', 'Experience', 9),
  g('GOODY_HEALING', 'Healing', 100),
  g('GOODY_HEALING', 'DamagePrereq', 60),
  g('GOODY_BARBARIANS_WEAK', 'MinBarbarians', 1),
  g('GOODY_BARBARIANS_STRONG', 'MinBarbarians', 2),
  g('GOODY_BARBARIANS_WEAK', 'BarbarianUnitClass', 'UNITCLASS_WARRIOR'),
  g('GOODY_BARBARIANS_WEAK', 'BarbarianUnitProb', 0),
  g('GOODY_BARBARIANS_WEAK', 'Bad', 1),
  { table: 'Units', type: 'UNIT_WARRIOR', column: 'GoodyHutUpgradeUnitClass', value: 'UNITCLASS_SPEARMAN' },
];

/**
 * The words of a civilization's effects during play (src/core/gameplay.ts): the one source for the editor, validation,
 * "What this mod does" and the settings index (fieldLabels.ts gives each input its key, `ext.gameplayRules.<kind>.<input>`).
 *
 * The rule: "Tables first, Lua last." An effect the game's own tables can give is a table edit (its
 * words are {@link TABLE_FORM_WORDS}: what the table counts, and how it differs from what a beginner might expect);
 * only an effect no table can give runs as a script, said in beginner words ({@link SCRIPT_WORDS}), never "Lua" or
 * "code".
 *
 * Pure data: nothing here imports the model, so the labels can be read from anywhere.
 */

/** How a script effect is said, wherever it is shown. */
export const SCRIPT_WORDS = {
  runs: 'This effect runs as a small script while the game plays.',
  multiplayer: 'A mod with an effect that runs as a script is marked for single player only. In multiplayer each computer would run it on its own, and the games could drift apart. In hot seat nobody has tried it.',
  fold: 'Effects during play',
} as const;

interface InputWords {
  label: string;
  hint: string;
}

interface ScriptWords {
  /** The choice in "Add an effect". */
  label: string;
  /** Why it is a script: the game's tables have no form of it (docs/gameplay-rules.md cites the game's code). */
  why: string;
  inputs: Readonly<Record<string, InputWords>>;
}

const bonus: InputWords = { label: 'Bonus building', hint: 'A building of this mod that nobody can build, one for each effect. Open it in the side list to say what it gives.' };

/** The effects that run as a script, by their stored kind. */
export const SCRIPT_WORDS_BY_KIND: Readonly<Record<string, ScriptWords>> = {
  capture: {
    label: 'Conquer a city for an instant reward',
    why: 'No table pays a fixed amount on conquest. The game’s own plunder gold (Traits.PlunderModifier) only multiplies a random amount.',
    inputs: {
      captureReward: { label: 'Conquest reward', hint: 'What each conquest pays, recaptures included. A city given in peace pays nothing.' },
      captureValue: { label: 'Reward per conquest', hint: 'A whole amount from 1 to 10,000.' },
    },
  },
  timedCapture: {
    label: 'Conquer a city for a temporary building',
    why: 'No table gives a building for a number of turns.',
    inputs: {
      target: bonus,
      captureDestination: { label: 'Bonus location', hint: 'The conquered city keeps its own timer; the capital’s bonus follows your capital.' },
      captureTurns: { label: 'Duration in game turns', hint: 'The turn of the conquest counts as the first. A recapture starts the timer again.' },
    },
  },
  founding: {
    label: 'Found a city other than your capital, for a building no other city of yours has yet',
    why: 'A free building from the unique ability goes to every city; no table gives it only while no other city has it.',
    inputs: { target: bonus },
  },
  branch: {
    label: 'Open or complete a social policy branch',
    why: 'Every player shares a branch’s opening and finishing bonus; no table gives one civilization a reward for a branch.',
    inputs: {
      milestone: { label: 'Branch milestone', hint: 'Opening the branch, or adopting its last policy.' },
      branchType: { label: 'Social policy branch', hint: 'One branch, or any of them. Ideologies are not branches here.' },
      branchReward: { label: 'Branch reward', hint: 'Culture once, or an end to resistance in every city you own.' },
      branchCulture: { label: 'Branch culture', hint: 'Culture given once per branch, a whole amount from 1 to 10,000.' },
    },
  },
  startPolicy: {
    label: 'Start with a social policy',
    why: 'No table gives a civilization a policy at the start (the game reads free technologies, units and buildings, not policies).',
    inputs: {
      policyRef: { label: 'Starting policy', hint: 'A policy of the game or of this mod.\nOpeners, finishers, tenets and policies with free choices or one-time units are left out.' },
    },
  },
  policy: {
    label: 'Adopt a social policy',
    why: 'No table pays production when a policy is adopted.',
    inputs: {
      source: { label: 'Production amount', hint: 'One turn of your empire’s culture, or a fixed amount, for each policy or tenet adopted. Not for opening a branch.' },
      amount: { label: 'Production granted', hint: 'A whole amount from 1 to 10,000, added to each active build.' },
      scope: { label: 'Receiving cities', hint: 'Every city with an active build, or the capital only. Empty queues and city focuses are skipped.' },
    },
  },
  population: {
    label: 'Give a building by number of citizens (for culture, faith or other effects)',
    why: 'The game’s yield per citizen (Building_YieldChangesPerPop) is never added to a city’s culture or faith, and holds yields only; a building by number of citizens, with a cap, has no table.',
    inputs: {
      target: bonus,
      step: { label: 'Citizens per bonus', hint: 'The city gets the building once for every full group of this many citizens.' },
      cap: { label: 'Maximum copies', hint: 'The most copies one city can hold, from 1 to 100.' },
    },
  },
  resources: {
    label: 'Have visible resources on or beside a city',
    why: 'The game’s resource yields count worked tiles anywhere in the city’s land, not visible resources within one tile.',
    inputs: {
      target: bonus,
      resources: { label: 'Eligible resources', hint: 'Counted on the city’s tile and the six beside it, worked or not, yours or not, once you can see them.' },
      threshold: { label: 'Tiles for second copy', hint: 'Any match gives one copy; this many give two. From 2 to 7.' },
    },
  },
  placement: {
    label: 'Place a resource on eligible land',
    why: 'No table places a resource on the map during play.',
    inputs: {
      deposit: { label: 'Resource to place', hint: 'Placed only where the game allows that resource (terrain, latitude and area).' },
      triggerTile: { label: 'Placement event', hint: 'When a city is founded beside empty tiles, or when the matching improvement is finished.' },
      chancePercent: { label: 'Chance per eligible tile (%)', hint: 'One roll per tile and player, remembered in the saved game even after a miss.' },
      quantity: { label: 'Uranium quantity', hint: 'How many Uranium one placement gives, from 1 to 10.' },
    },
  },
  trade: {
    label: 'Give a building per trade route',
    why: 'The game’s yields per trading partner (Traits table) count other players, not cities, and go to the empire, not a city. A building per route or partner city has no table.',
    inputs: {
      target: bonus,
      direction: { label: 'Route direction', hint: 'Your routes out, routes to you, or both.' },
      partner: { label: 'Trade partner', hint: 'Which other players’ routes count.' },
      measure: { label: 'Count by', hint: 'Distinct partner cities, single routes, or the gold per turn they earn you.' },
      scope: { label: 'Apply bonus', hint: 'Each home city counts its own routes, or the capital counts the empire’s.' },
      goldPerCopy: { label: 'Gold per bonus', hint: 'Gold per turn for each copy, added up before rounding down.' },
      cap: { label: 'Maximum copies', hint: 'The most copies one city can hold, from 1 to 100.' },
    },
  },
  connection: {
    label: 'Connect your cities to the capital',
    why: 'The game’s connection gold (Traits.CityConnectionTradeRouteChange) changes gold only; no table gives a building for a connection.',
    inputs: {
      target: bonus,
      connectionMode: { label: 'Connection bonus', hint: 'A copy in each connected city, or copies in the capital from connection gold.' },
      excludeBlockaded: { label: 'Exclude blockaded cities', hint: 'Yes: a city with a Harbor gets no copy while an enemy ship is within 2 tiles.\nIt must be an enemy ship you can see. A city without a Harbor is never blockaded.' },
      incomePercent: { label: 'Share of connection income (%)', hint: 'Copies equal to this share of connection gold per turn, rounded down.' },
      cap: { label: 'Maximum copies', hint: 'The most copies the capital can hold, from 1 to 100.' },
    },
  },
  treasury: {
    label: 'Hold gold during a golden age',
    why: 'No table gives a building for gold held.',
    inputs: {
      target: bonus,
      step: { label: 'Gold per bonus', hint: 'One copy in the capital for each full amount of gold held during a golden age.' },
      cap: { label: 'Maximum copies', hint: 'The most copies the capital can hold, from 1 to 100.' },
    },
  },
  unitGrant: {
    label: 'Give civilians or Great People a permanent promotion',
    why: 'A free promotion from the unique ability goes to units with a combat type; civilians and Great People have none (the game skips them).',
    inputs: {
      promotionId: { label: 'Permanent promotion', hint: 'A game promotion or one of this mod. Combat effects may do nothing for civilians.' },
      grantUnits: { label: 'Civilian types', hint: 'Only these exact types qualify. For soldiers, use starting promotions by combat type.' },
      allGreatPeople: { label: 'All Great People', hint: 'Every kind of Great Person, unique ones included.' },
    },
  },
  contact: {
    label: 'Meet a city-state at peace',
    why: 'No table gives Influence on meeting a city-state.',
    inputs: { amount: { label: 'Influence granted', hint: 'Once per city-state you have met, at the start of a turn at peace. War delays it.' } },
  },
  plot: {
    label: 'Finish an improvement, with a railroad on it if you like',
    why: 'No table pays a one-time reward when a tile is finished.',
    inputs: {
      improvement: { label: 'Improvement', hint: 'Paid once per tile you own with it intact.' },
      railroad: { label: 'Require a railroad too', hint: 'The tile needs an intact railroad as well; either may come first.' },
      amount: { label: 'Culture granted', hint: 'A whole amount from 1 to 10,000.' },
    },
  },
};

/** Option words of the choices above, by input, by stored value. */
export const OPTION_WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  captureReward: { faith: 'Faith', gold: 'Gold', culture: 'Culture', greatGeneral: 'Great General points' },
  captureDestination: { captured: 'Conquered city', capital: 'Current capital' },
  milestone: { open: 'Opening', complete: 'Completion' },
  branchReward: { culture: 'Gain culture', resistance: 'End resistance in every city' },
  source: { culture: 'Empire culture per turn', fixed: 'Fixed amount' },
  scope: { all: 'Every city', capital: 'Capital only', city: 'Per home city', empire: 'Empire total in capital' },
  triggerTile: { founding: 'Found a city beside empty tiles', completion: 'Complete its improvement' },
  direction: { outgoing: 'Outgoing', incoming: 'Incoming', both: 'Both directions' },
  partner: {
    foreign: 'Any other player',
    major: 'Major civilizations',
    minor: 'City-states',
    friend: 'Major civilizations you have a Declaration of Friendship with',
    friendlyOrMinor: 'City-states, and major civilizations you have a Declaration of Friendship with',
    otherTeam: 'Players on other teams',
  },
  measure: { cities: 'Distinct partner cities', routes: 'Individual routes', gold: 'Gold per turn earned by you' },
  connectionMode: { city: 'Each connected non-capital city', income: 'Connection income in the capital' },
};

/**
 * Effects kept from projects made before "Tables first" whose bonus could not become a table edit exactly (a building with
 * effects the table cannot hold); they still run, but none can be added.
 */
export const KEPT_WORDS: Readonly<Record<string, { label: string; instead: string }>> = {
  technology: { label: 'Know a technology', instead: 'Yields once a technology is known' },
  worked: { label: 'Count worked or assigned improvements', instead: 'Yields from worked improvements' },
  territory: { label: 'Move a combat unit onto team land', instead: 'Combat bonus in your lands' },
};

/** The effects the game's own tables give, offered first. `differs`: how the table's effect differs, in plain words. */
export const TABLE_FORM_WORDS = {
  perResident: {
    label: 'Yields per citizen',
    hint: 'Food, production, gold or science for every citizen of each city, through a building every city gets free.',
    differs:
      'The game counts every citizen, with no upper limit: +1 Gold per 5 citizens is 20 hundredths of 1 Gold per citizen, so 7 citizens give 1.4 Gold. Culture and faith per citizen do nothing in the game; for those, give a building by number of citizens below.',
  },
  withTechnology: {
    label: 'Yields once a technology is known',
    hint: 'Extra yields in every city once you know a technology, through a building every city gets free.',
    differs: 'Only the yields wait for the technology; anything else the building gives applies from the start.',
  },
  workedImprovement: {
    label: 'Yields from worked improvements',
    hint: 'Each worked tile with the improvement gives more, in every city.',
    differs: 'Counted per worked tile, with no groups and no upper limit. A pillaged improvement gives nothing.',
  },
  tradePartner: {
    label: 'Yields per trading partner',
    hint: 'Gold or culture for each other player you trade with, routes in either direction.',
    differs: 'The game counts players, not cities or routes, and adds the yield to your empire, not a city. Only gold and culture work.',
  },
  friendlyLand: {
    label: 'Combat bonus in your lands',
    hint: 'Every combat unit fights better in your territory, through a promotion each kind of combat unit starts with.',
    differs:
      'The game also counts land whose borders are open to you: a friendly city-state’s, or another civilization’s that opened its borders. It applies where the fight happens, and only combat strength changes there.',
  },
} as const;
export type TableForm = keyof typeof TABLE_FORM_WORDS;

/** The buttons that make a bonus item for an effect, and what the fold says around them. */
export const EFFECT_UI_WORDS = {
  intro: 'What your civilization gains while a game is played. The game’s own tables come first; an effect they cannot give runs as a small script.',
  tables: 'Through the game’s own tables',
  scripts: 'Effects that run as a script',
  add: 'Add an effect',
  addButton: 'Add effect',
  none: 'No effect runs as a script yet.',
  createBuilding: 'Create a +1 Culture bonus building',
  createTraining: 'Create a +15 XP building for newly trained units',
  carrier: 'Yields per citizen and yields once a technology is known go on a building of this mod every city gets free (the ability’s Free building); the button makes one if there is none.',
  carrierOther: 'Yields per citizen and yields once a technology is known go on the building every city gets free, but the ability’s Free building is a game building, whose yields would change for every player. Clear Free building to use a building of this mod instead.',
  carrierShared: (name: string) => `Others can have ${name} too, so what these add to it is theirs as well. For yields of this civilization alone, clear the ability’s Free building and use the buttons here, or set who can build ${name} to “Nobody (only given free)”.`,
  gameAbility: 'These belong to the civilization’s unique ability, which is changed on its own. The button below opens it.',
  openAbility: 'Change its unique ability',
  kept: 'Kept from an earlier version',
} as const;

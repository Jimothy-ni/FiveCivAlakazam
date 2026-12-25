/**
 * Labels and hints of the boxes (by key) of the technology, era, policy, belief,
 * game speed and difficulty editors. Merged into FIELD_LABELS by
 * ./fieldLabels.ts; kept in a file of its own. Base values cited here are in the
 * CITED arrays of ./tableFields/<table>.ts and checked by
 * tests/cited-values.test.ts.
 */

import type { FieldLabels } from './fieldLabels';

const TECHNOLOGY = {
  name: { label: 'Technology name' },
  Technology_PrereqTechs: { label: 'Requires' },
  'ext.leadsTo': {
    label: 'Leads to',
    hint: 'These will now also need yours. Without one, nothing comes after it in the tree.\nThey are technologies of the game, so yours sits in the middle of the tree.',
  },
  // (Its era, cost and square are columns of its row since format 9: their words are tableFields/technologies.ts `words`.)
  unlockedBy: { label: 'Unlocked by this technology', hint: 'The units, buildings, improvements, resources and changes of this mod that need it.' },
  makeNeed: {
    label: 'Make a game item need this technology',
    hint: 'Makes this technology unlock a game unit or building. If you already changed the item, this updates that change.',
  },
  crossWater: { label: 'Units can cross water', hint: 'What researching it lets land units do on water. Optics allows the coast, Astronomy the ocean.' },
  'texts.Help': { label: 'Help text', hint: 'What the technology unlocks or does, shown in its tooltip in the tree.' },
  'texts.Quote': { label: 'Quote', hint: 'Shown when research finishes; the game does not read it out. Empty: the technology’s name.\nThe voice is the one you choose under Discovery speech.' },
  AudioIntro: { label: 'Discovery speech', hint: 'Use the narration of a game technology, played when research finishes. Silent plays nothing.' },
  'texts.Civilopedia': { label: 'Civilopedia text', hint: 'The longer entry in the Civilopedia.' },
  'assets.icon': { label: 'Icon', hint: 'Square PNG. With none, a plain stand-in shows.' },
  Technology_Flavors: { label: 'How much computer players want it' },
};

const ERA = {
  name: { label: 'Era name', hint: 'Shown in the tech tree, the era pop-up and the game-setup list.' },
  row: {
    label: 'Based on',
    hint: 'Your era starts with that era’s music, costs and starting gifts.\nThe Information era is the usual choice for an era after it.',
  },
  eraTechs: { label: 'Technologies in this era', hint: 'Players reach the era by researching one of these.' },
  // CvCultureClasses.cpp 262-270; CultureOverview.lua 1282, 1449: the Great Works' era column.
  'texts.ShortDescription': {
    label: 'Short name',
    hint: 'The era as the Culture Overview’s lists of Great Works name it, for the works made in it. Empty: the era’s name.',
  },
};

const POLICY = {
  name: { label: 'Social policy name' },
  row: {
    label: 'Based on',
    hint: 'Yours starts with its effects; an empty box keeps its value.\nA branch opener or finisher has no branch: choose one for yours.',
  },
  PolicyBranchType: { label: 'Branch', hint: 'The branch the policy belongs to. Players adopt it from that branch’s panel once the branch is open.' },
  Level: { label: 'Ideology tier', hint: 'Tier 1 tenets come first; a tier 3 tenet needs two tier 2 tenets.' },
  GridX: { label: 'Column in the branch', hint: 'Where the icon sits on the branch panel. Liberty uses columns 1 to 5 and rows 1 and 2. Pick a free spot.' },
  GridY: { label: 'Row in the branch', hint: 'Row 1 is the top of the panel.' },
  Policy_PrereqPolicies: { label: 'Requires' },
  Policy_PrereqORPolicies: { label: 'Or requires one of these' },
  TechPrereq: { label: 'Unlocked by technology', hint: 'It cannot be adopted before this technology. No policy of the game uses it.' },
  'texts.Civilopedia': { label: 'Civilopedia text', hint: 'The longer entry in the Civilopedia.' },
};

const BELIEF = {
  name: { label: 'Religious belief name' },
  row: {
    label: 'Based on',
    hint: 'Yours starts with its effects; an empty box keeps its value.\nPick the kind of belief first: the list shows beliefs of that kind.',
  },
  beliefType: {
    label: 'Kind of belief',
    hint: 'Pantheon: picked with early faith. Founder: only the religion’s founder benefits.\nFollower: every city that follows it. Enhancer: added when the religion is enhanced. Reformation: needs the Reformation policy.',
  },
};

const GAME_SPEED = {
  name: { label: 'Game speed name' },
  row: { label: 'Based on', hint: 'Yours starts with its costs, deal lengths and calendar.\nAn empty box below keeps the value it starts with.' },
  overallSpeed: {
    label: 'Overall speed (%)',
    hint: 'Sets costs, build times and more together. Standard 100, Marathon 300, Epic 150, Quick 67.\nGreat People, the World Congress and how long leaders remember change with it too. Each box stays editable.',
  },
  GameSpeed_Turns: { label: 'Game length' },
};

const HANDICAP = {
  name: { label: 'Difficulty level name' },
  row: {
    label: 'Based on',
    hint: 'Yours starts with all its values; an empty box keeps them.\nThey are what you get, the computer players’ bonuses and the barbarians.',
  },
  copyAi: {
    label: 'Copy the computer players’ bonuses of',
    hint: 'Writes their costs, starting units and free technologies into this one; what you get stays.\nFor a difficulty between King and Emperor, start from King and copy Emperor, then soften it.',
  },
  HandicapInfo_Goodies: { label: 'Ancient ruin rewards' },
};

// docs/reference/game-code/projects.md. "Project" here is a project like the Apollo Program, not the mod.
const PROJECT = {
  name: { label: 'Project name' },
  row: {
    label: 'Based on',
    hint: 'Yours starts with its cost and limits. Do not pick a spaceship part.\nIt also starts with how much computer players want it. The Apollo Program is the usual choice (its strong wish for the spaceship is left out). The Manhattan Project also allows nuclear weapons for everyone once finished. Cities cannot build the spaceship parts.',
  },
  'texts.Help': { label: 'What it does (shown to players)', hint: 'Players see this in its tooltip.\nSay what finishing it gives, for example which units it unlocks.' },
  'texts.Civilopedia': { label: 'Civilopedia text', hint: 'The longer entry in the Civilopedia.' },
};

// docs/reference/game-code/city-states.md.
const CITY_STATE = {
  name: {
    label: 'City-state name',
    hint: 'It names its screens and its capital too. Choose one no civilization of the game has as a city.\nThe capital’s is the first under City names.',
  },
  row: {
    label: 'Based on',
    hint: 'Yours starts with its kind, colour and goals.\nIt takes the city look too, but not the name and city names. Riga is the usual choice: Maritime, with the usual Maritime goals.',
  },
  // One pick over its three ArtStyle columns (engine art, CvDllMinorCivInfo.h 33-36).
  cityLook: {
    label: 'City look',
    hint: 'The style of its cities on the map; nothing in play changes. Riga: European.\nYou pick one of the sets the game’s civilizations and city-states use.',
  },
  'texts.Adjective': { label: 'Adjective', hint: 'Used before nouns in the game’s messages, for example “Genevan”.' },
  'texts.Civilopedia': { label: 'History', hint: 'The history on its page in the Civilopedia.' },
};

// docs/reference/game-code/religions-great-works-routes.md, Parts 2 and 3.
const GREAT_WORK = {
  name: { label: 'Title', hint: 'Its name, shown in the city screen, in its tooltip and when it is opened, for example “The Odyssey”.' },
  'texts.Quote': {
    label: 'Passage shown when opened',
    hint: 'A writing needs one; for music you may leave it empty.\nIt is a short passage under its title, as each of the game’s books shows a line of its own. The game’s own music has none.',
  },
  'assets.image': {
    label: 'Picture',
    hint: 'PNG, about 3 by 4 or 4 by 3. A painting needs one; for the others it may not show. Not tried in a game yet.\nShown when it is opened. A writing or a piece of music with none shows the game’s own background for its kind, and may show it instead of yours. Your picture keeps its shape and is made 576 high, at most 976 wide, as the game’s paintings are.',
  },
  carriedBy: {
    label: 'How it reaches a game',
    hint: 'It exists in a game only when something makes it.\nThat is a Great Person whose name carries it, a building that gives it free when built, or archaeologists who dig it up.',
  },
};

// docs/reference/game-code/religions-great-works-routes.md Part 1.
const RELIGION = {
  name: { label: 'Religion name', hint: 'Shown in the founding screen, on city banners and in the Civilopedia.\nPlayers may still give their religion a name of their own when founding it.' },
  'texts.Civilopedia': { label: 'Civilopedia text' },
  'assets.icon': {
    label: 'Symbol',
    hint: 'A square PNG with a clear shape on a transparent background; it is made white.\nIt shows on city banners, in the founding screen and in the religion overview. The game’s own religions have white symbols too.',
  },
};

// docs/reference/game-code/religions-great-works-routes.md, Part 9: a city focus, like Wealth or Research.
const PROCESS = {
  name: { label: 'City focus name', hint: 'Its name in a city’s production list, its banner and the technology tree.' },
  row: {
    label: 'Based on',
    hint: 'Yours starts with its technology and its share of production.\nIt also starts with how much computer players want it. Wealth turns 25% of production into gold from Guilds; Research 25% into science from Education.',
  },
  'texts.Help': { label: 'What it does (shown to players)', hint: 'Players see this in its tooltip in the production list.\nSay what it turns production into, for example “Turns 25% of production into food.”' },
};

// docs/reference/game-code/encyclopedia-and-screens.md K3, K4.
const CONCEPT = {
  name: { label: 'Page title', hint: 'Shown in its section’s list and at the top of the page.\nThe Civilopedia’s search finds it by this title.' },
  'texts.Summary': {
    label: 'Page text',
    hint: 'What the page says. Leave an empty line between paragraphs: the game shows them as paragraphs.\nA page has no picture; the game’s pages have none either.',
  },
};

// src/core/schema/aiLeanings.ts.
const AI_LEANING = {
  name: { label: 'Name', hint: 'Only for you, in 5CAM and in “What this mod does”: the game shows no name for it.' },
  'ext.who': { label: 'Who leans this way', hint: 'Human players are never steered: for you it only changes what your advisors suggest.' },
  'texts.AdvisorCounsel': {
    label: 'Advice',
    hint: 'What the advisor chosen above says while this is on for you. Empty: no advice.\nIt is on for you too unless it is for city-states only.',
  },
};

// docs/reference/game-code/other-settings.md, "Flavors": a goal of this mod's own.
const FLAVOR = {
  name: {
    label: 'Goal name',
    hint: 'The game shows this name nowhere.\nA goal of the same name in another mod with the same identifier prefix counts as the same goal.',
  },
};

// docs/reference/game-code/ruins-victories-congress.md Parts A and B.
const UNIT_COMBAT = {
  name: {
    label: 'Combat type name',
    hint: 'The unit’s type in the Civilopedia and the combat preview (“+25% against …”), for example “Mercenaries”.',
  },
  row: {
    label: 'Can take the same promotions as',
    hint:
      'Yours starts with only the promotions its units can take.\nThe promotions are listed below. Nothing else comes along: a bonus aimed at this type’s units (the Stable’s for mounted units, the “Bonus vs Mounted” promotions) does not reach the new type until you add the new type to that bonus. Melee is the usual choice: its units can take the most promotions.',
  },
};

const GOODY_HUT = {
  name: {
    label: 'Reward name',
    hint: 'A short name, shown when the Shoshone choose their reward from a ruin, for example “Forty faith”.',
  },
  row: {
    label: 'Based on',
    hint: 'Yours starts with what it gives, its sound and its difficulty levels.\nOnly ruins at those levels give it. Its words are its own. Culture is the usual choice: found at every difficulty level, with one simple effect.',
  },
  'texts.Description': {
    label: 'What the ruin says',
    hint: 'The message when a unit finds it, for example “The ruins hold 40 Faith!”.\nThe game puts a number in only for its own gold, culture and the two faith rewards: write the amount in the words. Left empty, it is written from what the reward gives (“You find 20 culture in the ruins!”). Culture and faith grow with slower game speeds; the number in the words is the Standard speed’s.',
  },
};

export const TECHS_ERAS_CLONED_LABELS: FieldLabels = {
  process: PROCESS,
  concept: CONCEPT,
  aiLeaning: AI_LEANING,
  flavor: FLAVOR,
  otherModList: { name: { label: 'Name', hint: 'Only for you: the game shows no name for these entries.' } },
  unitCombat: UNIT_COMBAT,
  goodyHut: GOODY_HUT,
  cityState: CITY_STATE,
  greatWork: GREAT_WORK,
  religion: RELIGION,
  technology: TECHNOLOGY,
  era: ERA,
  policy: POLICY,
  belief: BELIEF,
  gameSpeed: GAME_SPEED,
  handicap: HANDICAP,
  project: PROJECT,
};

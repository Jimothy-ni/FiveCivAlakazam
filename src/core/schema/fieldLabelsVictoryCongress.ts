/**
 * Labels and hints of the boxes (by key) of the victory and World Congress editors, merged
 * into FIELD_LABELS by ./fieldLabels.ts. The words of their columns are in ./tableFields/<table>.ts (the one word
 * source); these are the boxes that are not columns: Based on, the texts and pictures. Every claim is from the game's
 * code (docs/reference/game-code/ruins-victories-congress.md).
 */

import type { FieldLabels } from './fieldLabels';
import { NAME_BLANKS, SESSION_FOUNDING_WORDS } from './victoryCongressWords';
import { sizeWords } from '../art/pictures';

export const VICTORY_CONGRESS_LABELS: FieldLabels = {
  victory: {
    row: {
      label: 'Based on',
      hint: 'Yours starts with its conditions and lists.\nIts lists are the Science victory’s spaceship parts, for example; “Start with no copied effects” leaves them out. The Science victory has no condition of its own, so it is the usual start for a victory of your own conditions.',
    },
    'texts.VictoryStatement': { label: 'Hall of Fame line', hint: 'Shown in the Hall of Fame and the leaderboard for a game won this way. Empty: its name followed by “!”.' },
  },
  victoryAward: {
    name: { label: 'Award name', hint: 'The heading of the message the team gets.' },
  },
  resolution: {
    row: {
      label: 'Based on',
      hint: 'Yours starts with its effects. Only Yea or Nay votes are offered.\nWorld Leader and Choose Host are left out: players vote for a civilization there, and the game lets such a vote pass only for those two.',
    },
    'texts.Help': { label: 'What it does (shown to players)', hint: 'Its tooltip in the World Congress screen. Empty: written from its effects, with their numbers.' },
  },
  leagueSession: {
    row: { label: 'Based on', hint: 'Yours starts with its vote, delegates and meetings.\nPick “Becomes United Nations” to keep the United Nations and its World Leader votes going.' },
    'texts.Help': { label: 'Announcement', hint: `The words shown when the session opens, under its name.\n${SESSION_FOUNDING_WORDS}` },
    'assets.sessionSplash': {
      label: 'Announcement picture',
      hint: `Shown when the session opens, ${sizeWords('sessionSplash')}. Empty: as the session it is based on.\nAnother shape gets black bars unless you choose Fill under it.`,
    },
  },
  leagueName: {
    name: {
      label: 'The name’s words',
      hint: `Write ${NAME_BLANKS.number.typed} for the count of sessions the host has held in a row and ${NAME_BLANKS.city.typed} for its capital.\nFor example, “${NAME_BLANKS.number.typed} Assembly of ${NAME_BLANKS.city.typed}”.`,
    },
    row: { label: 'Based on', hint: 'Any of the game’s names will do: only its words matter, and yours replace them.' },
  },
  leagueProject: {
    row: {
      label: 'Based on',
      hint: 'Yours starts with its cost, rewards and city focus.\nIt copies the city focus and the starting resolution too (the International Games’ needs Radio). World’s Fair: 350 production for each civilization.',
    },
    'texts.Help': { label: 'Words when finished', hint: 'Shown in the popup when the project is finished.' },
    'assets.projectSplash': {
      label: 'Picture when finished',
      hint: `Shown in the popup, ${sizeWords('projectSplash')}. Empty: as the project it is based on.\nThe popup opens when the project is finished, with the picture at its top. Another shape gets black bars unless you choose Fill under it.`,
    },
    'assets.icon': { label: 'Icon', hint: 'Square PNG, for its Civilopedia page. Empty: as the project it is based on.\nThe World Congress screen draws the same picture for every project.' },
  },
  leagueReward: {
    row: { label: 'Based on', hint: 'Yours starts with what this one gives. You can change it under What it gives.' },
    'texts.Help': { label: 'What it gives (shown to players)', hint: 'Shown beside the reward in the project’s popup. Say what it gives, for example “+2 Happiness.”' },
  },
};

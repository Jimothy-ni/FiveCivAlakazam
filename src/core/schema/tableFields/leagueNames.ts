/**
 * The LeagueNames table's friendly fields: a name the World Congress may take. Each time its
 * host changes the game draws one of the names at random (CvLeague::UpdateName, CvVotingClasses.cpp 6234-6243) and
 * fills in the session's number and the host's capital (GetName, 1919-1936). Its only setting is its words, the item's
 * name, written with the two blanks the game fills (src/core/schema/victoryCongressWords.ts); the United Nations' name replaces it.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { TableFields } from './types';

export const LEAGUE_NAMES_FIELDS: TableFields = {
  // Its words are its NameKey, written from the item's name.
  featured: ['ID', 'Type', 'NameKey'],
  tabs: [{ id: 'basics', label: TAB_NAMES.basics }],
  groups: [],
};

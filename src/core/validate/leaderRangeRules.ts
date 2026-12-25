/**
 * A leader's numbers against the game's own leaders, written once over the item as it ends
 * (./itemRules.ts), for a new civilization's leader and a change to a game leader alike. The ranges are measured from the
 * game's data (DB_LEADER_RANGES, tools/generate-civ5db.mjs): the playable civilizations' 43 leaders, no barbarian or
 * city-state. Each is a warning: the game takes the value, and a modder may mean it.
 *
 * What the game does with a goal: it reads a leader's Leader_Flavors rows into an array that starts at 0 for every goal
 * (CvInfos.cpp 5569; CvDatabaseUtility.cpp 218-221 and 256-263, iDefaultValue 0), copies it to a computer player
 * (CvFlavorManager.cpp 179; the -1 default at 188-191 is never met, since the array starts at 0) and varies each goal
 * by up to 2 either way, except a 0, which stays 0 (CvFlavorManager.cpp 197, 445-461). A personality number is varied
 * the same way, 0 included (CvDiplomacyAI.cpp 1788-1830, 1900-1915). So a goal with no row is 0 in the leader's
 * personality and is never varied. It is not dead for good: a strategy the computer adopts adds its own amounts to the
 * goals in play (CvFlavorManager.cpp 307-337, ChangeFlavors on the active goals), and the map's size moves Expansion
 * and Growth up or down (CvFlavorManager.cpp 355-409); only those raise it. 5CAM writes a row for every goal of a new leader, 5 where its box is blank
 * (childTables/tweaks.ts `startsAtFive`, written by generate/civilization.ts), so only a change that removes a game
 * leader's row, or a hand edit, leaves one out.
 */

import type { ItemRule, RuleIssue } from './itemRules';
import type { ItemView } from '../itemView';
import { andList } from '../format';
import { baseLeaderRange, COMMON_LEADER_FLAVORS, FLAVOR_NAMES, PERSONALITY_FIELDS } from '../schema/civ5data';
import { DB_LEADER_RANGES } from '../schema/civ5db.generated';
import { columnLabel } from '../schema/tableFields';
import { childTableSpec } from '../schema/childTables';
import { listWords } from '../schema/listWords';

// Not one the game never uses: no value of it makes a leader stand out.
const PERSONALITY_COLUMNS = PERSONALITY_FIELDS.filter((p) => !p.noEffect).map((p) => p.column);
/** The goals every game leader sets, each with its range. */
const GOALS_ALL_SET = Object.entries(DB_LEADER_RANGES.Leader_Flavors).filter(([, r]) => r.leaders === DB_LEADER_RANGES.leaders);
/** Their game names: what "Fill in blank goals" sets on a new leader (editors/civilization/AiBehaviour.tsx). */
export const LEADER_GOALS: readonly string[] = GOALS_ALL_SET.map(([type]) => type);
const goalName = (type: string) => FLAVOR_NAMES.find((f) => f.type === type)?.label ?? type;
/** The goals with a box of their own on the AI behaviour tab, in its order; the others are added under "Other goals". */
const COMMON_GOALS = COMMON_LEADER_FLAVORS.map((f) => f.type);
const shownAt = (type: string) => (COMMON_GOALS.includes(type) ? COMMON_GOALS.indexOf(type) : COMMON_GOALS.length);
/** How many blank goals a message names before "and N more". */
const BLANKS_NAMED = 5;
/** Its leader's row: a new civilization's is written with it, a change's is its own. */
const leaderValue = (view: ItemView, column: string) => (view.area === 'civilization' ? view.value('Leaders', column) : view.get(column));
const whose = (view: ItemView) => (view.area === 'civilization' ? 'its leader’s' : 'the leader’s');

export const LEADER_RANGE_RULES: ItemRule[] = [
  {
    id: 'leader.personalityInBaseRange',
    areas: ['civilization', 'leader'],
    columns: PERSONALITY_COLUMNS,
    ext: ['leader'],
    check: (view) => {
      const out: RuleIssue[] = [];
      for (const column of PERSONALITY_COLUMNS) {
        const v = leaderValue(view, column);
        const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
        // A value the box refuses is an error of its own, said once: not a whole number, or outside 1 to 12 for a new
        // leader (validateCivilization.ts) and 0 to 12 for a change (the Leaders boxes' limits, tableFields/leaders.ts).
        const lowest = view.area === 'civilization' ? 1 : 0;
        if (!Number.isInteger(n) || n < lowest || n > 12) continue;
        const r = baseLeaderRange('Leaders', column);
        if (!r || (n >= r.min && n <= r.max)) continue;
        out.push({
          severity: 'warning',
          field: view.fieldOf(column, 'Leaders'),
          message: `${whose(view)} “${columnLabel('Leaders', column)}” is ${n}, ${n < r.min ? 'lower' : 'higher'} than any of the game’s own leaders has it (they use ${r.min} to ${r.max}). The game takes it (and varies it by up to 2 either way, as it does every leader’s); keep it if you mean this leader to stand out.`,
        });
      }
      return out;
    },
  },
  {
    id: 'leader.goalsSet',
    areas: ['civilization', 'leader'],
    lists: ['Leader_Flavors'],
    check: (view) => {
      const out: RuleIssue[] = [];
      const field = view.fieldOfList('Leader_Flavors');
      // A problem about a list names it as the screen does ("What it focuses on: …"), as every list's problems do.
      const spec = childTableSpec('Leader_Flavors');
      const list = view.component && spec ? `${listWords(view.component, spec).label}: ` : '';
      const rows = view.rows('Leader_Flavors');
      const has = new Set(rows.map((r) => r.FlavorType).filter((t): t is string => typeof t === 'string'));
      // A goal with no row at all: 0 in the leader's personality, never varied (see the file's head).
      const missing = GOALS_ALL_SET.filter(([t]) => !has.has(t));
      if (missing.length > 0) {
        out.push({
          severity: 'warning',
          field,
          message: `${list}there is no entry for ${andList(missing.map(([t]) => goalName(t)))}. The game then counts ${missing.length === 1 ? 'it' : 'each'} as 0 in this leader’s personality and never varies it, so only a strategy the computer player adopts can raise it; every one of the game’s leaders sets ${missing.length === 1 ? 'it' : 'them'}. Add ${missing.length === 1 ? 'it' : 'them'} back, at 5 for an ordinary amount, unless you mean this.`,
        });
      }
      // A new leader's blank goals: written as 5 (the list's starting rows). Said once the leader sets a goal of its own,
      // naming the blanks the game's leaders set to more than one value; those every game leader has at 5 (the trade-route
      // goals, Airlift, Archaeology) are what a blank gives, so they are only mentioned.
      if (view.mode !== 'new' || view.area !== 'civilization') return out;
      const own = new Set((view.ownEdit('Leader_Flavors')?.added ?? []).map((r) => r.FlavorType).filter((t): t is string => typeof t === 'string'));
      if (own.size === 0) return out;
      const blanks = GOALS_ALL_SET.filter(([t]) => !own.has(t) && has.has(t));
      // In the order the editor shows them: the goals with a box of their own first, so Go to lands on the first blank box.
      const varied = blanks.filter(([, r]) => r.min !== r.max).sort(([a], [b]) => shownAt(a) - shownAt(b));
      if (varied.length === 0) return out;
      const atFive = blanks.filter(([, r]) => r.min === r.max).map(([t]) => goalName(t));
      const first = varied[0]![0];
      const named = varied.slice(0, BLANKS_NAMED).map(([t]) => goalName(t));
      const more = varied.length - named.length;
      out.push({
        severity: 'warning',
        field: COMMON_GOALS.includes(first) ? `${field}.${first}` : field,
        message:
          `${list}its leader leaves ${varied.length === 1 ? 'a goal' : `${varied.length} goals`} empty that the game’s own leaders each set for themselves: ${more > 0 ? `${named.join(', ')} and ${more} more` : andList(named)}. ` +
          `An empty goal is written as 5, an ordinary amount; each box shows what they use. ${varied.length === 1 ? 'Set it if 5 is not what you mean.' : 'Set them, or press “Fill in empty goals with 5”.'}` +
          (atFive.length > 0 ? ` (${andList(atFive)} can stay empty: every game leader has 5 there.)` : ''),
      });
      return out;
    },
  },
];

/**
 * Where a new map places a natural wonder, "The tiles around it" (the layout is data:
 * src/core/schema/editorLayout.ts `naturalWonderAround`): for each kind of neighbour, a line of what the game's own row
 * of the wonder has on (shown with its fold closed), and a note over the rows while its "Looks at" switch is off, when
 * the map reads none of them.
 */

import type { Hook, HookProps } from '.';
import { aroundNeedsColumn, NATURAL_WONDER_AROUND_GROUPS, NATURAL_WONDERS_OWN_METHOD } from '../../../../core/schema/tableFields/naturalWonders';
import { columnLabel } from '../../../../core/schema/tableFields';
import { yes } from '../../../../core/schema/fixedLists';
import { Terms } from '../../terms';

const T = 'Natural_Wonder_Placement';
// On as the map script reads it: any value but 0 (the one reading, src/core/schema/fixedLists.ts `yes`).
const on = yes;
/** The value it ends with: its own, else the game's. */
const valueOf = (p: HookProps, column: string): unknown => (p.cols[column] !== undefined && p.cols[column] !== null && p.cols[column] !== '' ? p.cols[column] : p.base?.[column]);

/** The rules of one kind of neighbour the game's row has on, in words ("at most 0 snow"), and whether its switch is on. */
function gameRules(p: HookProps, g: (typeof NATURAL_WONDER_AROUND_GROUPS)[number]): { on: boolean; rules: string[] } {
  const rules: string[] = [];
  for (const k of g.kinds) {
    const what = columnLabel(T, `MaximumAllowedAdjacent${k}`).replace(/^At most this many (?:of )?/, '');
    if (on(p.base?.[aroundNeedsColumn(k)]) && (k !== 'DeepWater' || Number(p.base?.[`RequiredNumberOfAdjacent${k}`] ?? 0) > 0)) rules.push(`at least ${String(p.base?.[`RequiredNumberOfAdjacent${k}`] ?? 0)} ${what}`);
    if (on(p.base?.[`AdjacentTilesAvoid${k}`])) rules.push(`at most ${String(p.base?.[`MaximumAllowedAdjacent${k}`] ?? 0)} ${what}`);
  }
  if (g.id === 'aroundPlot' && on(p.base?.AdjacentTilesAvoidAnyland)) rules.push('no land');
  return { on: on(p.base?.[g.care]), rules };
}

/** Whether the wonder is placed by special rules of its own (the Great Barrier Reef, the Rock of Gibraltar). */
const ownMethod = (p: HookProps) => NATURAL_WONDERS_OWN_METHOD.includes(p.row);

const OWN_METHOD: Record<string, Hook> = {
  'naturalWonder.ownMethod': { when: ownMethod },
  'naturalWonder.ownMethodNote': {
    render: (p) =>
      ownMethod(p) ? (
        <p className="rj-note" data-own-method>
          <Terms>{p.rowWords ?? 'This wonder'} is placed by special rules of its own in the map script, which read none of the settings below: they do nothing for it. How often it is chosen (Basics) still counts.</Terms>
        </p>
      ) : null,
  },
};

export const hooks: Record<string, Hook> = {
  ...OWN_METHOD,
  ...Object.fromEntries(
  NATURAL_WONDER_AROUND_GROUPS.flatMap((g) => [
    [
      `naturalWonder.limits.${g.id}`,
      {
        render: (p: HookProps) => {
          const game = gameRules(p, g);
          return (
            <p className="rj-note" data-game-limits={g.id}>
              <Terms>{game.on && game.rules.length > 0 ? `In the game: ${game.rules.join(', ')} next to it.` : `In the game: ${columnLabel(T, g.care).toLowerCase()} is off, so none of these is read.`}</Terms>
            </p>
          );
        },
      },
    ],
    [`naturalWonder.off.${g.id}`, { when: (p: HookProps) => !on(valueOf(p, g.care)) }],
    [
      `naturalWonder.offNote.${g.id}`,
      {
        render: (p: HookProps) =>
          on(valueOf(p, g.care)) ? null : (
            <p className="rj-note">
              <Terms>Not read while “{columnLabel(T, g.care)}” is off{on(p.base?.[g.care]) ? '' : ' (it is off for this wonder in the game)'}: switch it on above to use these.</Terms>
            </p>
          ),
      },
    ],
  ])
),
};

/**
 * What the project editor adds to the shared cloned-kind shell. A project is something a city works on, like the Manhattan Project
 * (not the mod itself). Basics: its cost and technology, and what the AI thinks
 * of it in "What it keeps". Who can build it: its limits and needs, with the
 * lists of projects and resources it needs. What it gives: what finishing it
 * does, with the items of this mod that need it. The columns are in
 * src/core/schema/tableFields/projects.ts; what the game's code does with each
 * is in docs/reference/game-code/projects.md.
 */

import { componentTypeName } from '../../../../core/ids';
import { projectEndValue, victoryWords, whatMakesProject, whatNeedsProject } from '../../../../core/schema/projects';
import { columnSpec } from '../../../../core/schema/tableFields';
import { COMPONENT_DEFS } from '../../../../core/registry';
import { useAppState } from '../../state';
import { useTypePrefix } from '../shared';
import { childTableSpec } from '../../../../core/schema/childTables';
import { FlavourRows } from './childFields';
import type { Hook, HookProps } from '../hooks';
import { isNew, kindOf } from '../../../../core/types';


/** "It shows only in games where the … victory is on": over the lists of who can build it. */
function VictoryNote({ component }: HookProps) {
  const { state } = useAppState();
  const prefix = useTypePrefix();
  // The victory it needs, as it ends up: its own choice ("None" is null), else what it keeps through this mod's projects it is based on.
  const victory = isNew(component, 'project') ? victoryWords(projectEndValue(state.project ?? undefined, component, prefix)('VictoryPrereq'), state.project ?? undefined, prefix) : undefined;
  const victoryBox = columnSpec('Projects', 'VictoryPrereq')?.spec;
  return (
    <>
      {victory && victoryBox && 'noneLabel' in victoryBox && (
        <p className="rj-notice" data-fields="VictoryPrereq">
          It shows only in games where the {victory} is on. To show it in every game, choose “{victoryBox.noneLabel}” under “{victoryBox.label}” above.
        </p>
      )}
    </>
  );
}

/** The items of this mod that need it: what makes finishing it matter. */
function NeededBy({ component }: HookProps) {
  const { state } = useAppState();
  const prefix = useTypePrefix();
  const type = componentTypeName('project', component, prefix);
  const needs = whatNeedsProject(state.project ?? undefined, type, prefix);
  const makes = whatMakesProject(state.project ?? undefined, type);
  return (
    <div className="rj-notice">
      {makes.length > 0 && (
        <p className="rj-words">
          Made, on reaching your capital, by: {makes.map((n) => `${COMPONENT_DEFS[kindOf(n)].label}: ${n.name.trim() || 'Unnamed'}`).join('; ')}.
        </p>
      )}
      {needs.length > 0 ? (
        <>
          <p className="rj-words">Needed by these items of this mod:</p>
          <ul>
            {needs.map((n) => (
              <li key={n.id}>
                {COMPONENT_DEFS[kindOf(n)].label}: {n.name.trim() || 'Unnamed'}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="rj-words">
          Nothing in this mod needs it yet. To make finishing it unlock a unit, open the unit and choose this project under “Needs this project first”. A victory of this mod can need it too.
        </p>
      )}
    </div>
  );
}


export const hooks: Record<string, Hook> = {
  'project.intro': {
    render: () => (
      <>
        A new project, like the Manhattan Project or the Apollo Program.{'\n'}A city works on it until it is finished, once or as many times as its limits allow.
        By itself a finished project only counts as built and tells every major civilization. It matters through what needs it (a unit’s “Needs this project
        first”, another project or a victory), through technology sharing, or by allowing nuclear weapons, which still need a project of their own each. It starts as the
        project you pick under Based on.
      </>
    ),
  },
  'project.victoryNote': { render: (p) => <VictoryNote {...p} /> },
  'project.neededBy': { render: (p) => <NeededBy {...p} /> },
  'project.flavours': {
    list: (p) => () => <FlavourRows component={p.component} table="Project_Flavors" baseType={p.row} onChildRows={p.setChildRows} things="projects" hint={childTableSpec('Project_Flavors')?.hint ?? ''} />,
  },
};

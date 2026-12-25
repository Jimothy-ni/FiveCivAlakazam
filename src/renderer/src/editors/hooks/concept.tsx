/**
 * An encyclopedia page's hooks, new or a change to one of the game's (the layouts are data,
 * src/core/schema/editorLayout.ts): the intro, the pickers of its section, place and advisor (the place offers only
 * pages of its section as it ends, never the page itself), and "Where it appears", the section as the game lists it
 * with this page in its place. The rules are in src/core/schema/concepts.ts; what the game's code does with each column
 * is in docs/reference/game-code/encyclopedia-and-screens.md.
 */

import { useMemo } from 'react';
import type { ModComponent } from '../../../../core/types';
import { isTweak } from '../../../../core/types';
import { componentTypeName } from '../../../../core/ids';
import { CONCEPT_ADVISORS, CONCEPT_SECTIONS, pagesAsTheyEnd, sectionLabel, whereItAppears } from '../../../../core/schema/concepts';
import { useAppState } from '../../state';
import { WORDS } from '../../../../core/vocabulary';
import { useTypePrefix } from '../shared';
import type { Hook, HookProps } from './index';
import { Terms } from '../../terms';

/** How many pages either side of this one "Where it appears" lists. */
const AROUND = 2;

/** The page's game name: a new page's own, a change's game page. */
function pageType(c: ModComponent, prefix: string): string {
  return isTweak(c) ? c.row.existing : componentTypeName('concept', c, prefix);
}

/**
 * The place picker's choices: the pages of the section it ends in, as the game lists them, the page itself left out;
 * a page chosen before the section changed stays, by its name and section, so the box never shows a code. Worked out
 * only for that box (the pages are worked out once per project).
 */
function usePlaceGroups(p: HookProps, wanted: boolean) {
  const { state } = useAppState();
  const prefix = useTypePrefix();
  const project = state.project ?? undefined;
  const self = pageType(p.component, prefix);
  const chosen = String(p.cols.InsertBefore ?? '');
  return useMemo(() => {
    if (!wanted) return [];
    const all = pagesAsTheyEnd(project, prefix);
    // The section as it ends: this box's own value, else (a change) the game page's after this mod's changes.
    const section = String(p.cols.CivilopediaHeaderType ?? all.find((x) => x.type === self)?.section ?? '');
    const pages = all.filter((x) => x.section === section && x.type !== self);
    const label = sectionLabel(section) ?? 'its section';
    const stale = chosen && !pages.some((x) => x.type === chosen) ? all.find((x) => x.type === chosen) : undefined;
    return [
      { label: `The game’s pages of ${label}`, options: pages.filter((x) => x.game).map((x) => ({ value: x.type, label: x.label })) },
      { label: 'This mod’s pages there', options: pages.filter((x) => !x.game).map((x) => ({ value: x.type, label: `${x.label} (this mod)` })) },
      ...(stale ? [{ label: 'Chosen before, not in this section', options: [{ value: stale.type, label: `${stale.label} (in ${sectionLabel(stale.section) ?? 'no section'})` }] }] : []),
    ].filter((g) => g.options.length > 0);
  }, [wanted, project, prefix, self, chosen, p.cols.CivilopediaHeaderType]);
}

/** Where the page is listed: its section as the game orders it, this page and the pages either side. */
function WhereItAppears({ component }: { component: ModComponent }) {
  const { state } = useAppState();
  const prefix = useTypePrefix();
  const project = state.project ?? undefined;
  const type = pageType(component, prefix);
  const found = useMemo(() => (type ? whereItAppears(project, prefix, type) : undefined), [project, prefix, type]);
  if (!type) return null;
  if (!found) return <p className="fc-note"><Terms>Not listed in the Civilopedia as it is: see the problems under “Section” and “Place it before”.</Terms></p>;
  const at = found.at - 1;
  const shown = found.pages.slice(Math.max(0, at - AROUND), at + AROUND + 1);
  return (
    <section className="fc-note" aria-label="Where it appears">
      <h3>Where it appears</h3>
      <p>
        In the Civilopedia, under Game Concepts, {found.section}: page {found.at} of {found.of}, as the game orders them.
        {found.loop ? ' Some pages there each ask to stand before the other, so the game keeps the order they were added in.' : ''}
      </p>
      <ol start={Math.max(0, at - AROUND) + 1}>
        {shown.map((x) => (
          <li key={x.type}>{x === found.self ? <strong>{x.label} (this page)</strong> : x.game ? x.label : `${x.label} (this mod)`}</li>
        ))}
      </ol>
      <p>The page shows its title and its text, with no picture. Its related pages show only in the advisor’s window, never in the Civilopedia.</p>
    </section>
  );
}

export const hooks: Record<string, Hook> = {
  'concept.intro': {
    render: () => (
      <>
        A page of your own in the Civilopedia, under Game Concepts.{'\n'}It is the place to explain what your mod adds. Pick one of the
        Civilopedia’s 25 sections and write its text; a mod cannot add a section. The page shows its title and text only.
      </>
    ),
  },
  'concept.box': {
    useBox: (p, column) => {
      // A React hook in a box's place: the place picker reads the project (the pages of its section); the other boxes skip the work.
      const place = usePlaceGroups(p, column === 'InsertBefore');
      const change = isTweak(p.component);
      // A change's blank keeps the game page's value, said as every change's box says it ("Keep (Cities)").
      const keep = (label: string | undefined) => (change ? { allowEmpty: WORDS.keep(label ?? 'None') } : {});
      const game = p.base?.[column];
      if (column === 'CivilopediaHeaderType') return { options: CONCEPT_SECTIONS.map((s) => ({ value: s.header, label: s.label })), ...keep(sectionLabel(game)) };
      if (column === 'Advisor') return { options: [...CONCEPT_ADVISORS], ...keep(CONCEPT_ADVISORS.find((a) => a.value === game)?.label) };
      if (column === 'InsertBefore') {
        return change
          ? { groups: place, allowEmpty: 'Where the game puts it', hint: 'It is listed just before this page of the same section. None chosen: it stays where the game puts it.' }
          : { groups: place, allowEmpty: 'At the end of its section' };
      }
      return {};
    },
  },
  'concept.where': { render: (p) => <WhereItAppears component={p.component} /> },
};

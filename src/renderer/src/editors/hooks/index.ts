/**
 * The registered hooks of the editor shell (../AreaEditor.tsx): the bespoke parts of each area, by the ids the placed layout (src/core/schema/editorLayout.ts) names them by, and the choices of each
 * area's "Based on". A hook is one part of an editor: what it draws, the keys it holds beyond those the layout names
 * (its own boxes), what it draws in place of a placed list, and what it gives a shared box.
 */

import { useMemo, type ReactNode } from 'react';
import type { ModComponent } from '../../../../core/types';
import { kindOf } from '../../../../core/types';
import { allSlots, type AreaLayout } from '../../../../core/schema/editorLayout';
import type { ExtraColumns } from '../../../../core/schema/tableFields';
import type { BaseValues } from '../../../../core/schema/baseRows';
import type { ItemView } from '../../../../core/itemView';
import { tweakRowName, tweakTargetInfo } from '../../../../core/schema/tweaks';
import { componentTypeName } from '../../../../core/ids';
import { useAppState, type ItemPatch } from '../../state';
import { useTypePrefix } from '../shared';
import { recordings } from './audio';
import { hooks as cloned } from '../cloned';
import { hooks as tweak } from './tweak';
import { basedOn as unitBasedOn, hooks as unit } from './unit';
import { basedOn as eraBasedOn, hooks as era } from './era';
import { basedOn as resourceBasedOn, hooks as resource } from './resource';
import { hooks as technology } from './technology';
import { hooks as concept } from './concept';
import { basedOn as improvementBasedOn, hooks as improvement } from './improvement';
import { basedOn as buildingBasedOn, hooks as building } from './building';
import { hooks as civilization } from '../civilization';
import { hooks as greatWork } from './greatWork';
import { hooks as religion } from './religion';
import { hooks as otherModList } from './otherModList';
import { hooks as naturalWonder } from './naturalWonder';
import { hooks as aiLeaning } from './aiLeaning';
import { hooks as translations } from './translations';

type Option = { value: string; label: string };
type Group = { label: string; options: Option[] };

/** The choices of an area's "Based on", and the words of its row. */
export interface BasedOnChoices {
  groups?: Group[] | undefined;
  options?: Option[] | undefined;
  /** The words of a choice ("Swordsman"), or '' when it is none of them. */
  labelOf: (value: string) => string;
  /** A change's game row in words ("Warrior"), for its blank name box. */
  rowWords?: string | undefined;
}

/** What every slot and hook of an editor is given. */
export interface HookProps {
  component: ModComponent;
  layout: AreaLayout;
  /** The table of its row ('' for the global rules). */
  table: string;
  /** Its row's columns (`columns`) and their writer. */
  cols: ExtraColumns;
  setCols: (columns: ExtraColumns) => void;
  /** The game row it starts from: its base (a new item), the row a change edits, or '' (none, or written fresh). */
  row: string;
  /** That row's values, for the "Keep (N)" of every box: a new item's base as it copies it (with this mod's changes to it). */
  base?: BaseValues | undefined;
  /** The item as it ends (core ItemView): the rows it keeps from its base as it copies them. */
  view: ItemView;
  /** The base in words ("Swordsman"), or ''. */
  baseName: string;
  /** A change's game row in words. */
  rowWords?: string | undefined;
  choices: BasedOnChoices;
  /** Changes any other part of the item; a function is given the item as it is when the change lands. */
  update: (patch: ItemPatch<ModComponent>) => void;
  setChildRows: (lists: ModComponent['lists']) => void;
  /** Another mod's tables that hang on the item: its "From <mod>" tab draws them, so they are not stray. */
  otherModLists?: ReadonlySet<string> | undefined;
  /** The keys of the boxes its "From <mod>" tabs draw: not drawn again among its leftover settings. */
  otherModFields?: ReadonlySet<string> | undefined;
}

/** One bespoke part. */
export interface Hook {
  render?: ((p: HookProps) => ReactNode) | undefined;
  /** Keys it holds beyond those its slot names (the boxes it shows only when set, the rules a change sets). */
  fields?: ((p: HookProps) => string[]) | undefined;
  /** In a `lists` slot: draws a placed list its own way (a function), hides it (null), or leaves it to the list field (undefined). */
  list?: ((p: HookProps, table: string) => (() => ReactNode) | null | undefined) | undefined;
  /** For a `box` slot: more for the box (a picker's choices, its blank's words, a hint). A React hook: it may read the project. */
  useBox?: ((p: HookProps, column: string) => Record<string, unknown>) | undefined;
  /** For a `when` slot: whether its slots are shown. */
  when?: ((p: HookProps) => boolean) | undefined;
  /** For "What it keeps": the hint under "Start with no copied effects". */
  switchHint?: ((p: HookProps) => string | undefined) | undefined;
  /** For "Based on": the choices narrowed or reordered for the kind. */
  choices?: ((groups: Group[], p: HookProps) => Group[]) | undefined;
}

export const HOOKS: Readonly<Record<string, Hook>> = { recordings, ...cloned, ...tweak, ...unit, ...era, ...resource, ...technology, ...concept, ...improvement, ...building, ...civilization, ...greatWork, ...religion, ...naturalWonder, ...aiLeaning, ...translations, ...otherModList };

/** The "Based on" choices of the hand-typed kinds (a cloned kind's are its area's rows and this mod's own). */
const BASED_ON: Partial<Record<string, BasedOnChoices>> = { unit: unitBasedOn, era: eraBasedOn, resource: resourceBasedOn, improvement: improvementBasedOn, building: buildingBasedOn };

/** No "Based on" (a technology or civilization is written fresh). */
const NO_CHOICES: BasedOnChoices = { labelOf: () => '' };

/** Whether a layout places a "Based on" picker (worked out once per layout). */
const HAS_BASED_ON = new WeakMap<AreaLayout, boolean>();
const hasBasedOn = (layout: AreaLayout): boolean => {
  let has = HAS_BASED_ON.get(layout);
  if (has === undefined) HAS_BASED_ON.set(layout, (has = allSlots(layout).some((s) => s.t === 'basedOn')));
  return has;
};

/** The choices of an area's "Based on" (and a change's row in words); worked out again only when the project's items change. */
export function useBasedOnChoices(layout: AreaLayout, component: ModComponent): BasedOnChoices {
  const components = useAppState().state.project?.components;
  const prefix = useTypePrefix();
  const existing = 'existing' in component.row ? component.row.existing : '';
  return useMemo(() => {
    if (layout.mode === 'change') return { labelOf: () => '', rowWords: layout.area === 'defines' ? undefined : tweakRowName(layout.area as never, existing) };
    const fixed = BASED_ON[layout.area];
    if (fixed) return fixed;
    if (!hasBasedOn(layout)) return NO_CHOICES;
    // A cloned kind: the game's rows, then this mod's own of the kind (you build on your own work).
    const info = tweakTargetInfo(layout.area as never);
    const kind = kindOf(component);
    const own = (components ?? [])
      .filter((c) => kindOf(c) === kind && c.id !== component.id)
      .map((c) => ({ value: componentTypeName(component.area as never, c, prefix), label: `${c.name} (this mod)` }));
    // The game's rows a new one may start from (a city focus: not a World Congress project's), then this mod's.
    const game = info.newGroups ?? info.groups;
    const groups = own.length > 0 ? [...game, { label: 'This mod', options: own }] : game;
    return { groups, labelOf: (v: string) => groups.flatMap((g) => g.options).find((o) => o.value === v)?.label ?? '' };
    // The component itself matters only by its id, area and row (its own name never lists it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, components, prefix, component.id, component.area, existing]);
}

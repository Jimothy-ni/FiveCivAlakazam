// Creation presets for the Add chooser. Existing items and rules have their own pickers.
import type { ComponentKind, ModComponent } from './types';
import { civilizationStart, newWonder } from './factory';

export interface Start {
  /** Stable id, e.g. 'civ.new'. */
  id: string;
  /** Its title in the creation catalogue. */
  title: string;
  /** The kind of component it adds. */
  kind: ComponentKind;
  /** The key of the box it opens in the added component's editor. */
  field: string;
  /** The components it adds, already set up; the first is opened. Missing: one new component of its kind. */
  preset?: () => ModComponent[];
}

export const STARTS: Start[] = [
  { id: 'civ.new', title: 'A new civilization', kind: 'civilization', field: 'name', preset: () => civilizationStart() },
  { id: 'building.wonder', title: 'A world wonder', kind: 'building', field: 'ext.availability', preset: () => [newWonder()] },
];

export const START_BY_ID: Record<string, Start> = Object.fromEntries(STARTS.map((s) => [s.id, s]));

/** The components a start adds: its preset, or one new component of its kind. */
export function startComponents(start: Start, create: (kind: ComponentKind) => ModComponent): ModComponent[] {
  return start.preset ? start.preset() : [create(start.kind)];
}

/**
 * A new flavor (docs/reference/game-code/other-settings.md, "Flavors"): which items of the mod give it a
 * value. A goal of the game is weighed by every leader that has it; a new one only by the leaders and items that name it
 * (the game reads a leader's value of every flavor there is, CvInfos.cpp 5569, and items' values by their FlavorType).
 * Browser-safe; read by the generator's preview and by validation.
 */

import type { ModProject } from '../types';

/** The names of the items of the project with a row naming `type` in one of their lists (a goal's value). */
export function flavorUsers(project: ModProject | undefined, type: string): string[] {
  const out: string[] = [];
  for (const c of project?.components ?? []) {
    const lists = c.lists ?? {};
    const names = Object.values(lists).some((edit) => (edit?.added ?? []).some((row) => (row as Record<string, unknown>).FlavorType === type));
    if (names) out.push(c.name.trim() || 'Unnamed');
  }
  return out;
}

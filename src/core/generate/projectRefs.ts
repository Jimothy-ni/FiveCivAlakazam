/**
 * The Types this project makes, for a row or column naming one of them: its file
 * then runs after that item's (a list's row naming this mod's promotion goes in
 * SQL). A free building or free unit names a class (format 9: a column of the
 * item, its class looked up when the format-8 file was migrated), so no class is
 * looked up when the mod loads any more.
 */

import { componentTypeName } from '../ids';
import type { Ctx } from './shared';
import { isNew, isTweak, type ModProject } from '../types';

/** Made once per generation pass: every item with lists asks for it. */
const PASS_TYPES = new WeakMap<Ctx, { components: ModProject['components']; types: ReadonlySet<string> }>();

/** Every Type this project makes (its items', and the classes of its units and buildings that have their own). */
export function projectTypes(ctx: Ctx): ReadonlySet<string> {
  const known = PASS_TYPES.get(ctx);
  if (known && known.components === ctx.project.components) return known.types;
  const out = new Set<string>();
  for (const c of ctx.project.components) {
    if (isTweak(c)) continue;
    out.add(componentTypeName(c.area, c, ctx.prefix));
    if (isNew(c, 'unit') && c.ext.availability.mode !== 'unique') out.add(componentTypeName('unitClass', c, ctx.prefix));
    if (isNew(c, 'building') && c.ext.availability.mode !== 'unique') out.add(componentTypeName('buildingClass', c, ctx.prefix));
  }
  PASS_TYPES.set(ctx, { components: ctx.project.components, types: out });
  return out;
}

/**
 * Puts an example's parts into a project: under names the project does not use yet, with every link between them
 * written with the project's own identifier prefix, and its pictures as the project saved them.
 *
 * Browser-safe and pure. The renderer saves the pictures (renderer/src/examplePictures.ts); its reducer calls this.
 */

import type { ExampleParts } from './exampleTools';
import { defaultTypePrefix } from './factory';
import { mintedTypes, modMark } from './ids';
import type { PackFile } from './packFiles';
import { followMovedTypes } from './references';
import type { ArtAsset, Assets, ModComponent, ModProject } from './types';
import { isNew } from './types';

/**
 * The prefix of a new project made from an example: that of its name, then the first three letters of its own mod id
 * (TNP7C2). Every copy of an example has the same name, and the game refuses the second of two mods that add the same
 * names, so two copies with one prefix could not both be on.
 */
export const copyTypePrefix = (project: ModProject): string => `${defaultTypePrefix(project.properties.name)}${modMark(project.properties.guid).slice(0, 3)}`;

interface PlacedExample {
  components: ModComponent[];
  files: PackFile[];
}

/** `saved`: the project's own record of each of the example's pictures, by the example's id for it. */
export function placeExample(
  parts: ExampleParts,
  saved: ReadonlyMap<string, ArtAsset>,
  project: ModProject,
  named: (components: readonly ModComponent[]) => ModComponent[],
): PlacedExample {
  // A picture that was not saved is left out: the item then shows what one without a picture shows.
  const own = (assets: Assets): Assets =>
    Object.fromEntries(Object.entries(assets).flatMap(([place, id]) => (!parts.assets.some((a) => a.id === id) ? [[place, id]] : saved.has(id) ? [[place, saved.get(id)!.id]] : [])));
  const pictured = parts.components.map((c) => {
    const next = { ...c, assets: own(c.assets) } as ModComponent;
    if (isNew(next, 'civilization')) next.ext = { ...next.ext, leader: { ...next.ext.leader, assets: own(next.ext.leader.assets) } };
    return next;
  });
  const placed = named(pictured);
  const prefix = project.properties.typePrefix ?? '';
  const moved = new Map<string, string>();
  parts.components.forEach((c, i) => {
    const after = mintedTypes(placed[i]!, prefix);
    mintedTypes(c, parts.typePrefix).forEach((m, k) => {
      const to = after[k]?.type;
      if (to && to !== m.type) moved.set(m.type, to);
    });
  });
  const taken = new Set((project.pack?.files ?? []).map((f) => f.name.toLowerCase()));
  const files = parts.files.flatMap((f) => {
    const asset = saved.get(f.sourceAssetId);
    if (!asset) return [];
    const [, stem, ext] = /^(.*?)(\.[^.]*)?$/.exec(f.name)!;
    let name = f.name;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem} ${n}${ext ?? ''}`;
    taken.add(name.toLowerCase());
    return [{ ...f, name, sourceAssetId: asset.id }];
  });
  return { components: followMovedTypes(placed, moved), files };
}

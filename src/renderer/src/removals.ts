/**
 * What was deleted since the project was opened, kept so that Undo can put it back exactly: the part itself (its id,
 * words, translations and links are inside it), its place in the list, the links to it that the delete cleared, the
 * Types other parts name it by, and the records of its pictures. A file under Maps and media is kept the same way.
 *
 * It lives in the window only, until the project is closed. While something is kept here its files are named in every
 * save (useProjectAutosave), so the clean-up of unused files leaves them alone and Undo never brings back a part
 * whose picture or recording is gone.
 */

import { heldByLinks, type HeldTypes } from '../../core/references';
import type { PackFile } from '../../core/packFiles';
import { assetIdsOf, isNew, kindOf, type ArtAsset, type ComponentKind, type ModComponent, type ModProject } from '../../core/types';

interface Kept {
  /** Unique while the app runs: the project's session and the edit that removed it. */
  key: string;
  /** The ids of the list it was in, in order, itself included. */
  order: string[];
  assets: ArtAsset[];
}
interface RemovedPart extends Kept {
  component: ModComponent;
  /** The parts whose "Who can build it?" named it; the delete left them with no civilization. */
  unlinked: string[];
  held: HeldTypes;
}
interface RemovedFile extends Kept {
  file: PackFile;
}
export type Removal = RemovedPart | RemovedFile;

const idOf = (r: Removal): string => ('component' in r ? r.component.id : r.file.sourceAssetId);

/** The name and kind of what was deleted, for the message and the list. */
export function removalName(r: Removal): { name: string; kind: ComponentKind | null } {
  return 'component' in r ? { name: r.component.name.trim() || 'Unnamed', kind: kindOf(r.component) } : { name: r.file.name, kind: null };
}

/** The id of the civilization a unique item is for, if it names one. */
function civilizationOf(c: ModComponent): string | null {
  if (!isNew(c, 'unit') && !isNew(c, 'building') && !isNew(c, 'improvement')) return null;
  const { availability } = c.ext;
  return availability.mode === 'unique' || availability.mode === 'exclusive' ? availability.civilizationComponentId : null;
}

/** The item with the civilization it is for set, while it is still for one. */
function withCivilization<T extends ModComponent>(c: T, id: string | null): T {
  if (!isNew(c, 'unit') && !isNew(c, 'building') && !isNew(c, 'improvement')) return c;
  const { availability } = c.ext;
  if (availability.mode !== 'unique' && availability.mode !== 'exclusive') return c;
  return { ...c, ext: { ...c.ext, availability: { ...availability, civilizationComponentId: id } } } as T;
}

/** `ids` with `id` back where it was in `order`: before the first that followed it, else after the last before it. */
function placeBack(ids: readonly string[], id: string, order: readonly string[]): string[] {
  if (ids.includes(id)) return [...ids];
  const was = order.indexOf(id);
  const next = order.slice(was + 1).find((x) => ids.includes(x));
  const before = order.slice(0, Math.max(was, 0)).reverse().find((x) => ids.includes(x));
  const at = next !== undefined ? ids.indexOf(next) : before !== undefined ? ids.indexOf(before) + 1 : 0;
  return [...ids.slice(0, at), id, ...ids.slice(at)];
}

/** The project without the part, and what Undo needs to put it back. */
export function removePart(project: ModProject, id: string, key: string, held: HeldTypes | undefined): { project: ModProject; removal: RemovedPart } | null {
  const component = project.components.find((c) => c.id === id);
  if (!component) return null;
  // Unlink anything that referenced the removed component, so deleting a civilization never leaves a
  // unit/building/improvement pointing at an id that no longer exists.
  const unlinked = project.components.filter((c) => c.id !== id && civilizationOf(c) === id).map((c) => c.id);
  const used = new Set(assetIdsOf(component));
  return {
    project: { ...project, components: project.components.filter((c) => c.id !== id).map((c) => (unlinked.includes(c.id) ? withCivilization(c, null) : c)) },
    removal: {
      key, component, unlinked,
      order: project.components.map((c) => c.id),
      assets: project.assets.filter((a) => used.has(a.id)),
      held: heldByLinks(component, project.properties.typePrefix, held),
    },
  };
}

/** The project without the file under Maps and media, and what Undo needs to put it back. */
export function removeFile(project: ModProject, id: string, key: string): { project: ModProject; removal: RemovedFile } | null {
  const files = project.pack?.files ?? [];
  const file = files.find((f) => f.sourceAssetId === id);
  if (!file) return null;
  return {
    project: { ...project, pack: { ...project.pack, files: files.filter((f) => f !== file) } },
    removal: { key, file, order: files.map((f) => f.sourceAssetId), assets: project.assets.filter((a) => a.id === id) },
  };
}

/**
 * The project with a removal put back, and the removals still kept. A link the delete cleared is set again, unless
 * the item has been given to someone else since; with several deleted, they can come back in any order.
 */
export function putBack(project: ModProject, removed: readonly Removal[], key: string): { project: ModProject; removed: Removal[]; removal: Removal } | null {
  const removal = removed.find((r) => r.key === key);
  if (!removal) return null;
  const id = idOf(removal);
  const have = new Set(project.assets.map((a) => a.id));
  const assets = [...project.assets, ...removal.assets.filter((a) => !have.has(a.id))];
  let rest: Removal[] = removed.filter((r) => r !== removal)
    // The others keep their place beside this one.
    .map((r) => ('component' in r === 'component' in removal ? { ...r, order: placeBack(r.order, id, removal.order) } : r));
  if ('file' in removal) {
    const files = project.pack?.files ?? [];
    const byId = new Map([...files, removal.file].map((f) => [f.sourceAssetId, f]));
    const back = placeBack(files.map((f) => f.sourceAssetId), id, removal.order).map((x) => byId.get(x)!);
    return { project: { ...project, assets, pack: { ...project.pack, files: back } }, removed: rest, removal };
  }
  const relink = (c: ModComponent) => (removal.unlinked.includes(c.id) && civilizationOf(c) === null ? withCivilization(c, id) : c);
  rest = rest.map((r) => ('component' in r ? { ...r, component: relink(r.component) } : r));
  // Its own civilization was deleted after it: no civilization for now, and linked again when that one comes back.
  let { component } = removal;
  const civilization = civilizationOf(component);
  if (civilization !== null && !project.components.some((c) => c.id === civilization)) {
    component = withCivilization(component, null);
    rest = rest.map((r) => ('component' in r && r.component.id === civilization ? { ...r, unlinked: [...r.unlinked, id] } : r));
  }
  const byId = new Map([...project.components.map(relink), component].map((c) => [c.id, c]));
  const components = placeBack(project.components.map((c) => c.id), id, removal.order).map((x) => byId.get(x)!);
  return { project: { ...project, assets, components }, removed: rest, removal };
}

/** The files Undo still needs, by name, for the save to leave in the project folder. */
export const keptFiles = (removed: readonly Removal[] | undefined, undoFiles: readonly string[] = []): string[] => [...new Set([...(removed ?? []).flatMap((r) => r.assets.map((a) => a.fileName)), ...undoFiles])];

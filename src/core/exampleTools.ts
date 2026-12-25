/**
 * What builds an example project: the shape of one, a deterministic finaliser so a committed
 * `project.5cam.json` is byte-stable (no random ids or GUIDs), and the parts of one ready to go into
 * another project. The examples 5CAM ships are listed in examples.ts; tests build theirs with the same tools.
 *
 * Browser-safe (no Electron, no fs): the projects are plain data. An example's pictures are files in its
 * `assets/` folder; here they are only named and sized.
 */

import { newProject } from './factory';
import { newGuid, newLocalId } from './ids';
import { freezeDatabaseIds } from './migrate';
import type { PackFile } from './packFiles';
import type { ArtAsset, ModComponent, ModProject } from './types';
import { type ComponentKind, isNew } from './types';

export interface ExampleProject {
  /** Its folder's name, e.g. "north-pole". */
  slug: string;
  /** Human title shown in listings. */
  title: string;
  /** One line on what is in it. */
  summary: string;
  /** The component kinds this example showcases. */
  showcases: ComponentKind[];
  /** Build the project fresh (already finalised: deterministic ids and GUID). */
  build(): ModProject;
}

/** An example's parts, to put into a project (examplePlace.ts gives its links that project's names). */
export interface ExampleParts {
  name: string;
  /** The words a new project made from it starts with. */
  properties: { teaser: string; description: string };
  /** The prefix its links to its own items are written with. */
  typePrefix: string;
  components: ModComponent[];
  /** Its pictures, by the ids `components` and `files` use for them. */
  assets: ArtAsset[];
  files: PackFile[];
}

/** A tiny seeded PRNG (mulberry32) so a slug always yields the same GUID. */
function seededRng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Point a unique item at its civilization's new id. */
function remapUnique(c: ModComponent, ids: Map<string, string>) {
  if (!(isNew(c, 'unit') || isNew(c, 'building') || isNew(c, 'improvement'))) return;
  const availability = c.ext.availability;
  if (availability.mode !== 'unique' && availability.mode !== 'exclusive') return;
  const civ = availability.civilizationComponentId;
  c.ext = { ...c.ext, availability: { ...availability, civilizationComponentId: civ !== null ? (ids.get(civ) ?? civ) : null } };
}

/** Give the gameplay rules of a civilization ids of their own, and point them at the items' new ids. */
function remapRules(c: ModComponent, ids: Map<string, string>, fresh: boolean) {
  if (c.area !== 'civilization' || !c.ext.gameplayRules) return;
  c.ext = { ...c.ext, gameplayRules: c.ext.gameplayRules.map((rule, index) => {
    const next = { ...rule, id: fresh ? newLocalId() : c.id + '_rule' + index };
    if (next.kind === 'unitGrant' && next.promotionId.startsWith('project:')) {
      const id = next.promotionId.slice('project:'.length);
      next.promotionId = 'project:' + (ids.get(id) ?? id);
    }
    if ('target' in next) next.target = ids.get(next.target) ?? next.target;
    if (next.kind === 'worked' && next.extraImprovements) {
      next.extraImprovements = next.extraImprovements.map(ref =>
        ref.startsWith('project:') ? 'project:' + (ids.get(ref.slice(8)) ?? ref.slice(8)) : ref);
    }
    if (next.kind === 'startPolicy' && next.policyRef.startsWith('project:')) {
      const id = next.policyRef.slice('project:'.length);
      next.policyRef = 'project:' + (ids.get(id) ?? id);
    }
    if ('improvement' in next && next.improvement.startsWith('project:')) {
      const id = next.improvement.slice('project:'.length);
      next.improvement = 'project:' + (ids.get(id) ?? id);
    }
    return next;
  }) };
}

/**
 * Replace the random ids/GUID a project picked up from the factories with values
 * derived only from its slug, rewriting the fields that reference a component id
 * (a child's unique availability) so the links survive. The result is identical
 * on every run, so the committed JSON never spuriously changes.
 */
function finaliseExample(slug: string, project: ModProject): ModProject {
  const rng = seededRng(slug);
  const idMap = new Map<string, string>();
  project.components.forEach((c, i) => idMap.set(c.id, `c${i}`));

  const components = project.components.map((c) => {
    const next = { ...c, id: idMap.get(c.id)! } as ModComponent;
    remapUnique(next, idMap);
    remapRules(next, idMap, false);
    return next;
  });

  // Freeze database identities exactly as a save would, so the committed JSON is
  // already in the loaded, current-format state (a load round-trip is a no-op).
  return freezeDatabaseIds({
    ...project,
    properties: { ...project.properties, guid: newGuid(rng) },
    components,
    ...(project.pack ? { pack: { ...project.pack, files: project.pack.files.map((f) => ({ ...f, target: idMap.get(f.target) ?? f.target })) } } : {}),
  });
}

/** Build a project with shared mod-property defaults, then finalise it. */
export function example(slug: string, name: string, fill: (p: ModProject) => void): ModProject {
  const project = newProject(name, 'FiveCivAlakazam examples');
  project.properties.teaser = `${name}, an example mod made with 5CAM.`;
  project.properties.description = `${name}, an example mod made with 5CAM.`;
  fill(project);
  return finaliseExample(slug, project);
}

/**
 * The parts of an example under fresh ids, with no identity fixed yet: put into a project, its items are new
 * ones, named and numbered there like any other.
 */
export function partsOf(example: ExampleProject): ExampleParts {
  const project = example.build();
  const ids = new Map(project.components.map((c) => [c.id, newLocalId()]));
  const components = project.components.map((c) => {
    const next = { ...c, id: ids.get(c.id)! } as ModComponent;
    delete next.dbName;
    remapUnique(next, ids);
    if (isNew(next, 'civilization')) {
      const leader = { ...next.ext.leader };
      const ability = { ...next.ext.ability };
      delete leader.dbName;
      delete ability.dbName;
      next.ext = { ...next.ext, leader, ability };
    }
    remapRules(next, ids, true);
    return next;
  });
  return {
    name: project.properties.name,
    properties: { teaser: project.properties.teaser, description: project.properties.description },
    typePrefix: project.properties.typePrefix ?? '',
    components,
    assets: project.assets,
    files: (project.pack?.files ?? []).map((f) => ({ ...f, target: ids.get(f.target) ?? f.target })),
  };
}

/**
 * Project health summary (browser-safe): a one-glance roll-up of a project's
 * size, validation state, the database identities and registry methods it uses,
 * and whether it is ready to export. Built from the same validation and build
 * manifest the rest of the app uses, so it can never disagree with them. Pure so
 * the dashboard can be unit-tested without the renderer.
 */

import type { ComponentKind, ModProject, ValidationIssue } from './types';
import { COMPONENT_DEFS, COMPONENT_KINDS } from './registry';
import { buildAuditManifest } from './manifest';
import { validateProject } from './validate';
import type { PackageNeed } from './schema/packages';
import { mintedTypes } from './ids';
import { plural } from './format';
import { isTweak, kindOf } from './types';
import { gameTestsFor, type GameTestEntry } from './gameTests';
import type { WrittenText } from './languages';

interface KindCount {
  kind: ComponentKind;
  label: string;
  count: number;
}

export interface ProjectHealth {
  components: number;
  /** Per-kind counts, in registry order, omitting kinds with none. */
  byKind: KindCount[];
  errors: number;
  warnings: number;
  /** Distinct Civ V database `Type`s this mod introduces. */
  databaseTypesCreated: number;
  /** The new things a user made (every component but a change to the game). */
  newThings: number;
  /**
   * What those bring along that the game counts as entries of its own (a
   * civilization's leader, unique ability and colours, an item's class, an
   * improvement's build action), in words, with how many: "1 leader".
   */
  broughtAlong: { what: string; count: number }[];
  /** Registry methods used, with row counts. */
  methodsUsed: { id: string; label: string; rows: number }[];
  /** No errors → ready to export. */
  exportReady: boolean;
  /** The game tests its content needs that nobody has seen in a game yet (gameTests.ts), its own first. */
  gameTests: GameTestEntry[];
}

/** The words for what a new item brings along, by `MintedType.what`; colours and classes counted together. */
const ALONG_WORDS: Record<string, [string, string]> = {
  leader: ['leader', 'leaders'],
  'unique ability': ['unique ability', 'unique abilities'],
  'player colour': ['colour', 'colours'],
  'primary colour': ['colour', 'colours'],
  'secondary colour': ['colour', 'colours'],
  'unit class': ['unit class (what lets it be built)', 'unit classes (what lets them be built)'],
  'building class': ['building class (what lets it be built)', 'building classes (what lets them be built)'],
  'build action': ['way to build an improvement', 'ways to build an improvement'],
};

/** What the mod's new items bring along, grouped as {@link ALONG_WORDS} words them, in first-seen order. */
function broughtAlong(project: ModProject): { what: string; count: number }[] {
  const prefix = project.properties.typePrefix ?? '';
  const counts = new Map<string, number>();
  for (const c of project.components) {
    for (const m of mintedTypes(c as Parameters<typeof mintedTypes>[0], prefix)) {
      if (!m.what) continue;
      const one = ALONG_WORDS[m.what]?.[0] ?? m.what;
      counts.set(one, (counts.get(one) ?? 0) + 1);
    }
  }
  return [...counts].map(([one, count]) => {
    const many = Object.values(ALONG_WORDS).find(([o]) => o === one)?.[1] ?? `${one}s`;
    return { what: plural(count, one, many), count };
  });
}

/**
 * @param generatorWarnings what generation had to say (floating techs, appended eras, …, and the error of an item it
 *   had to leave out) — pass `generateMod(project).warnings` so the dashboard's
 *   total matches what the preview and export report show; validation alone
 *   would miss them.
 * @param validationIssues the project's validation issues. Pass them in to reuse
 *   a validation pass the caller already ran (the preview validates once and
 *   shares the result); omitted, health validates the project itself.
 */
export function projectHealth(
  project: ModProject,
  generatorWarnings: ValidationIssue[] = [],
  validationIssues?: ValidationIssue[],
  /** The packages the mod needs, from the same validation pass (the live analysis); otherwise worked out here. */
  packageNeeds?: PackageNeed[],
  /** The texts the generated mod writes (GeneratedMod `writtenTexts`), for the game tests of its translations. */
  writtenTexts?: readonly WrittenText[]
): ProjectHealth {
  const manifest = buildAuditManifest(project, [], [], packageNeeds);
  const issues = validationIssues ?? validateProject(project);
  const all = [...issues, ...generatorWarnings];
  const errors = all.filter((i) => i.severity === 'error').length;
  const warnings = all.length - errors;

  const counts = new Map<ComponentKind, number>();
  for (const c of project.components) counts.set(kindOf(c), (counts.get(kindOf(c)) ?? 0) + 1);
  const byKind = COMPONENT_KINDS.filter((k) => counts.get(k)).map((kind) => ({
    kind,
    label: COMPONENT_DEFS[kind].label,
    count: counts.get(kind)!,
  }));

  return {
    components: project.components.length,
    byKind,
    errors,
    warnings,
    databaseTypesCreated: manifest.databaseTypesCreated.length,
    newThings: project.components.filter((c) => !isTweak(c)).length,
    broughtAlong: broughtAlong(project),
    methodsUsed: manifest.methodsUsed,
    exportReady: errors === 0,
    gameTests: gameTestsFor(project, packageNeeds, undefined, writtenTexts),
  };
}

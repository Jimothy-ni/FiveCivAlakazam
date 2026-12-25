/**
 * Machine-readable build audit manifest.
 *
 * A compact, deterministic summary of what a build produced — the components and
 * database identities it creates, which registry methods it used, and the files
 * it writes in their load order. Useful for debugging and tests. Pure and browser-safe so the preview can show
 * it and tests can assert on it.
 */

import type { BuiltFile, ComponentKind, ModComponent, ModProject, ValidationIssue } from './types';
import { mintedTypes, normalizeTypePrefix } from './ids';
import { catalogMethodsUsed } from './methodCatalog';
import type { PackageNeed } from './schema/packages';
import { CLONE_RELATIONSHIPS, copiedChildTables } from './schema/cloneCoverage';
import { kindOf, noCopiedEffects } from './types';

type FileFormat = 'xml' | 'sql' | 'art' | 'audio' | 'modinfo' | 'other';

interface ManifestFile {
  path: string;
  format: FileFormat;
  /** Whether OnModActivated runs this file as a database update. */
  updateDatabase: boolean;
  /** Its md5 as written, so the next export can tell a file changed since (auditFile.ts). */
  md5?: string;
}

export interface BuildManifest {
  mod: { name: string; version: number };
  components: { id: string; kind: ComponentKind; name: string; databaseType: string | null }[];
  /** Every Civ V database `Type` this mod introduces, sorted. */
  databaseTypesCreated: string[];
  /** Registry methods that actually contributed rows, with the row count. */
  methodsUsed: { id: string; label: string; rows: number }[];
  /**
   * For each "clone a base row" component kind in the mod, which child tables the
   * clone copies (inherited) and which known ones it intentionally leaves out —
   * so the boundary between a row clone and child-table inheritance is explicit.
   */
  cloneCoverage: {
    kind: ComponentKind;
    parentTable: string;
    copied: string[];
    omitted: { table: string; reason: string }[];
    note?: string | undefined;
    /** Components that start with no copied effects, and the effect tables each leaves out. Only when there are some. */
    skipped?: { component: string; tables: string[] }[] | undefined;
  }[];
  /** Files in the order they are written / their database updates run. */
  files: ManifestFile[];
  /** Why the files are ordered as they are. */
  loadOrderNote: string;
  warnings: ValidationIssue[];
  /** The audit file's own md5 (auditFile.ts), once it is written. */
  auditMd5?: string;
}

const LOAD_ORDER_NOTE =
  'XML database updates run before SQL ones (SQL clones/overrides reference the rows XML inserts); ' +
  'a clone-and-author row that clones another item of this mod is generated after its source.';

/**
 * The Types a component introduces (ids.ts `mintedTypes`): its own first, then a civilization's leader, ability and
 * colours, a class, a build action. None for a change to the game's own row or for rows of another mod's list.
 */
const componentDbTypes = (c: ModComponent, prefix: string): string[] => mintedTypes(c, prefix).map((m) => m.type);

export function fileFormat(path: string): FileFormat {
  if (path.endsWith('.xml')) return 'xml';
  if (path.endsWith('.sql')) return 'sql';
  if (path.endsWith('.modinfo')) return 'modinfo';
  if (/\.(wav|ogg|mp3)$/i.test(path)) return 'audio';
  if (path.startsWith('Art/') || path.endsWith('.dds')) return 'art';
  return 'other';
}

/**
 * Build the audit manifest from a project and the final file list (paths +
 * database-update flags, already in load order).
 */
export function buildAuditManifest(
  project: ModProject,
  files: (Pick<BuiltFile, 'path' | 'updateDatabase'> & { md5?: string })[],
  warnings: ValidationIssue[],
  /** The packages the mod needs (validate/index.ts packageNeeds), when the caller has them; otherwise worked out. */
  packageNeeds?: PackageNeed[]
): BuildManifest {
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const components = project.components.map((c) => ({
    id: c.id,
    kind: kindOf(c),
    name: c.name,
    databaseType: componentDbTypes(c, prefix)[0] ?? null,
  }));

  const databaseTypesCreated = [...new Set(project.components.flatMap((c) => componentDbTypes(c, prefix)))].sort();

  // Every catalogue method the mod actually uses, with a usage count — sourced
  // from the descriptive method catalogue so the audit file has all generated
  // effects, not just the three first-class keyed-yield ones.
  const methodsUsed = catalogMethodsUsed(project, packageNeeds);

  // Clone coverage for the cloneable kinds this mod actually uses, in catalogue
  // order: what each clone inherits vs. intentionally leaves behind.
  const kindsPresent = new Set(project.components.map((c) => kindOf(c)));
  const cloneCoverage = CLONE_RELATIONSHIPS.filter((r) => kindsPresent.has(r.kind)).map((r) => {
    // Components of this kind that start with no copied effects, each with the tables it leaves out.
    const skipped = project.components
      .filter((c) => kindOf(c) === r.kind && noCopiedEffects(c))
      .map((c) => ({ component: c.name, tables: copiedChildTables(r.kind, true).skipped.map((t) => t.table) }))
      .filter((s) => s.tables.length > 0);
    // What at least one of them copies: a list all of them leave out is under `skipped` alone.
    const copied = new Set(project.components.filter((c) => kindOf(c) === r.kind).flatMap((c) => copiedChildTables(r.kind, noCopiedEffects(c)).copied.map((t) => t.table)));
    return {
      kind: r.kind,
      parentTable: r.parentTable,
      copied: r.copied.map((t) => t.table).filter((t) => copied.has(t)),
      omitted: r.omitted,
      // The note tells of every list of the kind, so it is left out when one is.
      ...(r.note && r.copied.every((t) => copied.has(t.table)) ? { note: r.note } : {}),
      ...(skipped.length > 0 ? { skipped } : {}),
    };
  });

  return {
    mod: { name: project.properties.name, version: project.properties.version },
    components,
    databaseTypesCreated,
    methodsUsed,
    cloneCoverage,
    files: files.map((f) => ({ path: f.path, format: fileFormat(f.path), updateDatabase: f.updateDatabase, ...(f.md5 !== undefined ? { md5: f.md5 } : {}) })),
    loadOrderNote: LOAD_ORDER_NOTE,
    warnings,
  };
}

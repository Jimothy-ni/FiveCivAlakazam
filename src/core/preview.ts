/**
 * Preview grouping (browser-safe): reshape a generated mod into a per-component
 * view — each component with its plain-English explanation, the Civ V registry
 * methods it actually uses, and the files it produced — plus the shared files
 * (text, icon atlases) that belong to no single component.
 *
 * This is what lets the preview pane show "what each component does and which
 * files it touches" instead of a flat list, surfacing the method registry to the
 * user. Pure so it can be unit-tested without the renderer.
 */

import type { ComponentKind, ModProject } from './types';
import type { ExplainEntry, GeneratedMod } from './generate';
import { COMPONENT_DEFS } from './registry';
import { componentMethodsUsed } from './methodCatalog';
import { kindOf } from './types';

interface PreviewFile {
  path: string;
  updateDatabase: boolean;
}

interface PreviewMethod {
  label: string;
  /** It runs as a script during play. */
  script: boolean;
  /** How many rows the component contributes through this method. */
  rows: number;
}

interface ComponentGroup {
  id: string;
  kind: ComponentKind;
  name: string;
  /** Heading for the group (the explain entry's title, else "<Kind>: <name>"). */
  title: string;
  /** Plain-English lines describing what the component does. */
  details: string[];
  /** Database names, files and tables, for the "Technical details" fold. */
  technical: string[];
  /** Registry methods the component uses (only kinds with registered methods have any). */
  methods: PreviewMethod[];
  files: PreviewFile[];
}

export interface PreviewGroups {
  components: ComponentGroup[];
  /** Files shared across the mod (GameText, IconAtlases): no single owner. */
  sharedFiles: PreviewFile[];
}

export function groupGeneration(project: ModProject, generated: GeneratedMod): PreviewGroups {
  // Index the generated explanations and files by component once, so grouping is
  // linear instead of re-scanning both full arrays for every component. Building
  // the buckets in source order preserves the original per-component ordering.
  const explainByComponent = new Map<string, ExplainEntry[]>();
  for (const e of generated.explain) {
    if (e.componentId) (explainByComponent.get(e.componentId) ?? setAndGet(explainByComponent, e.componentId)).push(e);
  }
  const filesByComponent = new Map<string, PreviewFile[]>();
  const sharedFiles: PreviewFile[] = [];
  for (const f of generated.files) {
    const file = { path: f.path, updateDatabase: f.updateDatabase };
    if (f.componentId) (filesByComponent.get(f.componentId) ?? setAndGet(filesByComponent, f.componentId)).push(file);
    else sharedFiles.push(file);
  }

  const components: ComponentGroup[] = project.components.map((c) => {
    const entries = explainByComponent.get(c.id) ?? [];
    const methods = componentMethodsUsed(c).map((m) => ({ label: m.label, script: m.mechanism === 'lua', rows: m.rows }));
    return {
      id: c.id,
      kind: kindOf(c),
      name: c.name,
      title: entries[0]?.title ?? `${COMPONENT_DEFS[kindOf(c)].label}: ${c.name || '(unnamed)'}`,
      details: entries.flatMap((e) => e.details),
      technical: entries.flatMap((e) => e.technical ?? []),
      methods,
      files: filesByComponent.get(c.id) ?? [],
    };
  });

  return { components, sharedFiles };
}

/** Insert a fresh array for `key` and return it, so callers can push in one expression. */
function setAndGet<T>(map: Map<string, T[]>, key: string): T[] {
  const arr: T[] = [];
  map.set(key, arr);
  return arr;
}

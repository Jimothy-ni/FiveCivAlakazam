/**
 * Project format 16: what the names shown make of the game's own names (Types, text keys) changed, once and for all, when
 * a file of an older format is opened. The loader reads such a file by the names it was saved with
 * (ids.ts `withNamesAsBefore`); then, in this step:
 *
 * 1. each item never exported gets the Type its name makes now, and the links follow (unnamedTypes.ts);
 * 2. each translation goes to the role its text has now (textRolesBefore.ts);
 * 3. a project with scripts or XML files of its own is told the old and new names, for 5CAM changes no such file.
 *
 * Browser-safe.
 */

import { quotedName } from './format';
import { generateMod } from './generate';
import { normalizeTypePrefix, withNamesAsBefore } from './ids';
import { withCarriedRoles, type WrittenText } from './languages';
import { rolesBefore } from './textRolesBefore';
import type { ModProject } from './types';
import { settleUnnamedTypes } from './unnamedTypes';

/** The texts each item writes, in order; none for an item whose texts cannot all be known. */
function textsByItem(project: ModProject): Map<string, WrittenText[]> {
  const out = new Map<string, WrittenText[]>();
  try {
    const { writtenTexts, unwritten = [] } = generateMod(project);
    for (const w of writtenTexts ?? []) if (w.owner && !unwritten.includes(w.owner)) (out.get(w.owner) ?? out.set(w.owner, []).get(w.owner)!).push(w);
  } catch {
    // A mod that cannot be made: its translations stay as they are.
  }
  return out;
}

/**
 * The project's translations under the roles its texts have now. Its texts are the same before and after the names
 * changed, in the same order, so each one's old role leads to its new one. What cannot be told stays as it was saved, and
 * validation lists it. A translation 0.5.0 put with another text is said.
 */
function translationsFollow(saved: ModProject, settled: ModProject, changed: string[]): ModProject {
  if (!saved.components.some((c) => c.translations?.length)) return settled;
  const [was, is] = [withNamesAsBefore(() => textsByItem(saved)), textsByItem(settled)];
  const components = settled.components.map((c, i) => {
    const [before, now] = [was.get(c.id), is.get(c.id)];
    if (!c.translations?.length || !before || !now || before.length !== now.length) return c;
    const roles = withNamesAsBefore(() => rolesBefore(saved.components[i]!, normalizeTypePrefix(saved.properties.typePrefix), before.map((w) => w.tag)));
    const roleNow = new Map<string, string>();
    // (A text made from another has no translation of its own.)
    now.forEach((w, k) => {
      if (w.key && !w.derived && w.text === before[k]!.text) roleNow.set(roles[k]!.saved061, w.key);
    });
    const kept = c.translations.map((t) => ({ ...t, key: roleNow.get(t.key) ?? t.key }));
    const { list, moved } = withCarriedRoles(kept, now.map((w, k) => (roles[k]!.saved050 === roles[k]!.saved061 ? w : { ...w, legacyKey: roles[k]!.saved050 })));
    if (moved > 0) changed.push(`${quotedName(c.name)}: ${moved === 1 ? 'a translation was' : `${moved} translations were`} moved to the text ${moved === 1 ? 'it belongs' : 'they belong'} to, where this version looks for ${moved === 1 ? 'it' : 'them'} (the words are unchanged)`);
    return { ...c, translations: list } as typeof c;
  });
  return { ...settled, components };
}

/** At most this many names in the notice: more than anybody reads there. */
const MOST_NAMES = 30;

/** What a project with scripts or XML files of its own is told when names it may use in them changed. */
function scriptsNote(project: ModProject, renamed: readonly (readonly [string, string])[]): string | undefined {
  const own = (project.pack?.files ?? []).filter((f) => /\.(?:lua|\w*xml)$/i.test(f.name));
  if (!own.length || !renamed.length) return undefined;
  const names = renamed.slice(0, MOST_NAMES).map(([was, is]) => `${was} is now ${is}`);
  const more = renamed.length - names.length;
  return `The game now knows some parts of this mod by other names. 5CAM does not change your own files: if ${own.length === 1 ? own[0]!.name : 'a script or XML file under Maps and media'} uses an old name, write the new one in it and import it again. ${names.join(', ')}${more > 0 ? `, and ${more} more` : ''}`;
}

/** A project read as an older version saved it, by the names that version made, as format 16 has it. */
export function toFormat16(saved: ModProject, changed: string[]): ModProject {
  const { project, renamed } = settleUnnamedTypes(saved);
  const note = scriptsNote(project, renamed);
  if (note) changed.push(note);
  return translationsFollow(saved, project, changed);
}

/**
 * Output collision pass. Validation runs the real generator and looks at what
 * it would write, so any two components that land on the same file, icon
 * atlas or text key are caught however the clash arose: a rename followed by
 * reuse of the old name, two names that differ only in spacing or letter case
 * ("Iron Works" / "IronWorks"), or a name that equals another's derived file
 * ("Hawk Flag" and Hawk's flag). Checking the generator's own output, not a
 * re-derivation of its naming rules, means a new generator cannot slip past.
 *
 * File paths are compared case-folded: Windows file systems ignore
 * letter case, so `Unit_Foo.sql` and `unit_foo.sql` are one file there.
 */

import { soundIdForScript } from '../art/audio';
import { ISSUES_PAGE } from '../exportNames';
import type { ModComponent, ModProject, ValidationIssue } from '../types';
import type { GeneratedMod } from '../generate';
import { BASE_ART_FILES } from '../schema/baseData.generated';
import { isGameTextKey } from '../schema/gameTextKeys';
import { leaderTypeName, mintedTypes, normalizeTypePrefix, type MintedType, type TypeKind } from '../ids';
import { andList, humanizeType, quotedName, possessive } from '../format';
import { gameKeyIndex, gameRowMatching, keyIndex, situation } from '../schema/diplomacy';
import { DB_CIVILIZATIONS } from '../schema/civ5db.generated';
import { isNew, isTweak, textKey } from '../types';
import { tweakRowName, tweakTargetInfo } from '../schema/tweaks';

/** Base-game art file names, case-folded (the game's file lookup ignores case and folder). */
const BASE_ART = new Set(BASE_ART_FILES.map((f) => f.toLowerCase()));

/** A file the export writes, art included, with the component it belongs to, or the file under Maps and media it is. */
export interface OutputFile {
  path: string;
  owner: string | undefined;
  media?: string;
}

/** An order-independent key for a pair of component ids. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Which of two clashing components to rename: the one whose database identity
 * is not frozen yet (renaming a frozen one would not move its identifiers, and
 * a released mod's saves depend on them), else the later one in the list.
 */
export function whichToRename(project: ModProject, first: string, second: string): string {
  const frozen = (id: string) => Boolean((project.components.find((c) => c.id === id) as { dbName?: string } | undefined)?.dbName?.trim());
  if (frozen(second) && !frozen(first)) return first;
  return second;
}

/**
 * Push an error for every pair of components whose output collides, skipping
 * pairs in `skip` (already reported for sharing a Type, which makes every one
 * of their files and keys clash too). Returns every file the export writes, for
 * the length check (./fileNameLengths.ts).
 */
export function validateOutputCollisions(
  project: ModProject,
  issues: ValidationIssue[],
  skip: ReadonlySet<string>,
  generated: GeneratedMod,
  /** Per component, its Types the base game already uses (already reported): text keys made from them clash for the same reason and the same fix clears both. */
  baseTypeClashes: ReadonlyMap<string, ReadonlySet<string>> = new Map()
): OutputFile[] {
  const nameOf = (id: string | undefined) => project.components.find((c) => c.id === id)?.name ?? 'a part';

  /** Said when one item writes something twice: both come from its one name, so renaming it would not help. */
  const SELF_CLASH = `This is a fault in 5CAM, not in your mod, and renaming will not help. Remove one of the two, a picture or a text, and the mod can be exported. Please report it at ${ISSUES_PAGE}.`;
  const report = (first: string | undefined, second: string | undefined, sameOne: string, both: string) => {
    if (first && second && first !== second && skip.has(pairKey(first, second))) return;
    const componentId = second ?? first ?? null;
    if (first === second || !first || !second) {
      // One item twice: renaming does not help. A clash with output of no item (a shared file): renaming it does.
      const advice = first === second ? sameOne : sameOne.replace(SELF_CLASH, 'Rename it.');
      issues.push({ severity: 'error', componentId, field: 'name', message: `${quotedName(nameOf(componentId ?? undefined))} ${advice}` });
    } else {
      issues.push({
        severity: 'error',
        componentId,
        field: 'name',
        message: `${quotedName(nameOf(second))} and ${quotedName(nameOf(first))} ${both} Rename ${quotedName(nameOf(whichToRename(project, first, second)))}.`,
      });
    }
  };

  /** An error about a file under Maps and media, at its row there: it is the file that can be renamed. */
  const reportFile = (file: string, words: string) =>
    issues.push({ severity: 'error', componentId: null, page: 'page:media', field: `file:${file}`, message: `“${file}” ${words} Give the file another name and add it again under Maps and media.` });

  const outputs: OutputFile[] = [
    ...(generated.pack?.jobs ?? []).map((job) => ({ path: job.path, owner: undefined, media: job.file.name })),
    ...generated.files.map((f) => ({ path: f.path, owner: f.componentId })),
    ...generated.iconJobs.flatMap((j) => j.sizes.map((size) => ({ path: `Art/${j.fileBase}_${size}.dds`, owner: j.componentId }))),
    ...generated.audioJobs.map((j) => ({ path: j.path, owner: j.componentId })),
    ...generated.imageJobs.map((j) => ({ path: `Art/${j.fileName}`, owner: j.componentId })),
  ];
  const byFoldedPath = new Map<string, OutputFile>();
  for (const out of outputs) {
    const key = out.path.toLowerCase();
    const first = byFoldedPath.get(key);
    if (!first) {
      byFoldedPath.set(key, out);
      continue;
    }
    // Two files under Maps and media are told apart where they are planned (packPlan.ts).
    if (first.media && out.media) continue;
    const media = first.media ?? out.media;
    if (media) {
      const owner = first.media ? out.owner : first.owner;
      reportFile(media, `has the name of a file ${owner ? quotedName(nameOf(owner)) : 'the mod itself'} writes (${out.path}), so one would replace the other.`);
      continue;
    }
    const sameCase = first.path === out.path ? `the file ${out.path}` : `the files ${first.path} and ${out.path}, which Windows treats as one file,`;
    report(
      first.owner,
      out.owner,
      `writes ${sameCase} twice, so one would replace the other. ${SELF_CLASH}`,
      `both write ${sameCase} so one would replace the other when the mod is installed.`
    );
  }

  // A file named like one the base game loads replaces the game's own art
  // everywhere it is used (the game finds files by name, ignoring folders).
  for (const out of outputs) {
    if (!out.path.startsWith('Art/')) continue;
    const name = out.path.slice(out.path.lastIndexOf('/') + 1);
    if (!BASE_ART.has(name.toLowerCase())) continue;
    if (out.media) {
      reportFile(out.media, 'has the same name as one of the game’s own files, so it would replace the game’s art wherever that is used.');
      continue;
    }
    issues.push({
      severity: 'error',
      componentId: out.owner ?? null,
      field: 'name',
      message: `${quotedName(nameOf(out.owner))} writes the art file ${name}, which has the same name as a file of the game, so it would replace the game’s own art. Rename it.`,
    });
  }

  // Different filenames can register the same script, or the same SoundID.
  for (const { name, script, sound } of generated.pack?.audioScripts ?? []) {
    const item = generated.audioJobs.find(job => job.script === script || (job.sound ?? soundIdForScript(job.script)) === sound);
    if (!item) continue;
    issues.push({
      severity: 'error',
      componentId: null,
      page: 'page:media',
      field: `file:${name}`,
      message: `“${name}” would have the same sound name in the game as ${item.label} for ${quotedName(nameOf(item.componentId))}. Rename the file on your computer and add it again, or remove one of the two recordings.`,
    });
  }

  // Icon atlases are rows keyed by name (and size): a second registration of a
  // name is rejected by the game, leaving one component with the other's icons.
  const atlasOwner = new Map<string, string | undefined>();
  for (const job of generated.iconJobs) {
    if (!atlasOwner.has(job.atlas)) {
      atlasOwner.set(job.atlas, job.componentId);
      continue;
    }
    report(
      atlasOwner.get(job.atlas),
      job.componentId,
      `registers its icons twice under one name (Modders: ${job.atlas}). ${SELF_CLASH}`,
      `both register their icons under one name (Modders: ${job.atlas}), so the game would keep only one set of icons.`
    );
  }

  // Text keys: the later text silently wins in GameText.xml.
  const reported = new Set<string>();
  const newKeys = new Set((generated.newTextKeys ?? []).map((k) => k.tag));
  const byId = new Map(project.components.map((c) => [c.id, c]));
  for (const conflict of generated.textConflicts ?? []) {
    const key = `${conflict.tag}|${conflict.firstOwner ?? ''}|${conflict.secondOwner ?? ''}`;
    if (reported.has(key)) continue;
    reported.add(key);
    // Two changes giving the same game row new words under the game's own key (a rank's name, a policy branch's
    // title): the words, not a name, clash, so the advice is to keep them in one change.
    const second = conflict.secondOwner ? byId.get(conflict.secondOwner) : undefined;
    const first = conflict.firstOwner ? byId.get(conflict.firstOwner) : undefined;
    if (!newKeys.has(conflict.tag) && second && isTweak(second) && second.area !== 'defines' && first && first !== second) {
      const info = tweakTargetInfo(second.area);
      const screen = info.screenText?.(second.row.existing);
      const isName = (screen?.name ?? []).some((n) => n.tag === conflict.tag);
      const column = isName ? info.textColumn : info.helpColumn;
      const words = (isName ? (info.textWords?.name?.label ?? 'New name') : (info.textWords?.help?.label ?? 'New description')).toLowerCase();
      const row = info.rowWords?.(second.row.existing, project) ?? tweakRowName(second.area, second.row.existing);
      issues.push({
        severity: 'error',
        componentId: second.id,
        field: column ? textKey(column) : 'name',
        message: `${quotedName(second.name)} and ${quotedName(first.name)} both give ${row} a ${words}, and the game keeps one. Keep it in one change.`,
      });
      continue;
    }
    report(
      conflict.firstOwner,
      conflict.secondOwner,
      `has two different texts under one name in the game (Modders: ${conflict.tag}), so only the second shows. ${SELF_CLASH}`,
      `both have a text under the same name in the game (Modders: ${conflict.tag}), so only one of the two would show.`
    );
  }

  gameTextKeyClashes(project, generated, issues, baseTypeClashes);
  likeKeyClashes(project, generated, issues);

  return outputs;
}

/**
 * The game finds a leader's lines with SQL LIKE (CvGame::GetDiploResponse: `Tag like Response`, where `_` is any one
 * character and letters match in either case), so a key of this mod can land in a leader's pool by accident:
 *  - a line's own key (the Response 5CAM writes), read as a pattern, also matching another text of the game or this
 *    mod, which the leader would then say too;
 *  - any key this mod writes (a line's, a name's, a description's) that a game row's pattern matches, so that leader,
 *    or every leader for a shared row, would say it (a change's name key TXT_KEY_LEADER_ALEXANDER_DEFEATED_5CAM_NAME
 *    in Alexander's defeat lines; a prefix DENOUNCE in the shared TXT_KEY_DENOUNCE% lines).
 * Both are errors, with the fix (the name the key is made from, or the identifier prefix) and Go to on that name.
 * The game's side is indexed once (schema/diplomacy.ts), so a project of hundreds of lines is checked in a few ms.
 */
function likeKeyClashes(project: ModProject, generated: GeneratedMod, issues: ValidationIssue[]): void {
  const keys = generated.newTextKeys ?? [];
  if (keys.length === 0) return;
  const lines = generated.likeKeys ?? [];
  const modIndex = lines.length ? keyIndex(keys.map((k) => k.tag)) : undefined;
  const nameOf = (id: string | undefined) => project.components.find((c) => c.id === id)?.name ?? 'a part';
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const said = new Set<string>();
  // The key is made from the item's name (a new civilization's leader's, for its leader's keys) or a change's name, and
  // the identifier prefix: the fix is one of those, and Go to opens the name's box.
  const fixOf = (owner: string | undefined, tag: string): { field: string; fix: string } => {
    const c = project.components.find((x) => x.id === owner);
    const leaderKey = !!c && isNew(c, 'civilization') && tag.startsWith(`TXT_KEY_${leaderTypeName(c, prefix)}`);
    const what = leaderKey ? { field: MINTED_FIELD.leader!, name: 'the leader' } : c && isTweak(c) ? { field: 'name', name: 'this change' } : { field: 'name', name: 'it' };
    return { field: what.field, fix: `Rename ${what.name}${prefix ? ', or change the identifier prefix in Mod properties' : ''}.` };
  };
  const say = (owner: string | undefined, tag: string, message: string) => {
    const key = `${owner ?? ''}|${message}`;
    if (said.has(key)) return;
    said.add(key);
    const { field, fix } = fixOf(owner, tag);
    issues.push({ severity: 'error', componentId: owner ?? null, field, message: `${quotedName(nameOf(owner))}: ${message} ${fix}` });
  };
  const lineKeys = new Set(lines.map((l) => l.tag));
  for (const { tag, owner } of lines) {
    const other = gameKeyIndex().find(tag) ?? modIndex!.find(tag, tag);
    if (other) {
      say(
        owner,
        tag,
        `What the leader says: the name 5CAM gives one of its lines also fits ${isGameTextKey(other) ? 'a text of the game' : 'another text of this mod'} (the game matches it loosely), so the leader would sometimes say that text instead.`
      );
    }
  }
  for (const { tag, owner } of keys) {
    const row = gameRowMatching(tag);
    if (!row) continue;
    const civ = DB_CIVILIZATIONS.find((c) => c.leader === row.leader)?.label;
    const who = row.leader === 'GENERIC' ? 'every leader' : civ ? `the leader of ${civ}` : humanizeType(row.leader, 'LEADER_');
    const line = lineKeys.has(tag);
    say(
      owner,
      tag,
      `${line ? 'What the leader says: the name 5CAM gives one of its lines' : 'the name 5CAM gives one of its texts'} fits the game’s own pattern for what ${who} says (“${situation(row.type)?.label ?? 'a situation'}”), so ${who} would say ${line ? 'this line' : 'that text'} too.`
    );
  }
}

/** The box each kind of minted Type is named in (a linked edit's name), for `ValidationIssue.field`, so Go to opens it; else `name`. */
export const MINTED_FIELD: Partial<Record<TypeKind, string>> = { leader: 'ext.leader.name', trait: 'ext.ability.name' };

/** Whether the database name a minted Type comes from is frozen (set at the first export): renaming then no longer moves it. */
export function mintedTypeFrozen(c: ModComponent, minted: MintedType): boolean {
  const civ = isNew(c, 'civilization') ? c : undefined;
  const frozen = minted.kind === 'leader' ? civ?.ext.leader.dbName : minted.kind === 'trait' ? civ?.ext.ability.dbName : c.dbName;
  return Boolean(frozen?.trim());
}

/**
 * The fix for a name the game already has, in words. A name whose database
 * name is frozen (the item was exported) cannot be fixed by renaming it, so
 * then the ways that do change it come first: the identifier prefix, or a
 * duplicate under a new name.
 */
export function nameClashFix(opts: { what?: string | undefined; prefix: string; frozen: boolean }): string {
  const it = opts.what ? `the ${opts.what}` : 'it';
  if (opts.frozen) {
    return (
      `Renaming ${it} no longer changes this: the name the game knows it by was fixed when the mod was first exported. ` +
      `${opts.prefix ? 'Change' : 'Set'} the identifier prefix in Mod properties and choose “Keep the new prefix”, or use Duplicate, give the copy a new name and delete this one. ` +
      `Either way the game sees new items, so games saved with the old version may not load.`
    );
  }
  const rename = `Rename ${it}`;
  return opts.prefix ? `${rename} so its name differs from the game’s.` : `${rename}, or set an identifier prefix in Mod properties so everything this mod adds gets names of its own.`;
}

/**
 * A text label the mod inserts that the game already has. Language_en_US's
 * Tag is unique, so the insert fails and the game drops the mod's whole
 * GameText.xml: every name and description of the mod is missing in game. The
 * Type check does not catch it, since a new Type can still make a game key: a
 * unit named "Brute" is UNIT_BRUTE, new to the game, but its name key
 * TXT_KEY_UNIT_BRUTE is the Barbarian Warrior's. Every key the generator
 * writes is checked (generated.newTextKeys), whatever kind made it; a game
 * text the mod rewrites on purpose (deleted first) is not among them. Keys
 * made from a Type that already has a base-Type error are left out (the same
 * fix clears both); keys made from another of the component's names are not.
 */
function gameTextKeyClashes(
  project: ModProject,
  generated: GeneratedMod,
  issues: ValidationIssue[],
  baseTypeClashes: ReadonlyMap<string, ReadonlySet<string>>
): void {
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  // One error per component and name the keys come from (a civ's leader and ability have boxes of their own).
  const groups = new Map<string, { owner: string | undefined; from: MintedType | undefined; tags: string[] }>();
  for (const { tag, owner } of generated.newTextKeys ?? []) {
    if (!isGameTextKey(tag)) continue;
    const c = project.components.find((x) => x.id === owner);
    const minted = c ? mintedTypes(c, prefix) : [];
    // The Type the key is made from: the longest of the component's that it starts with; else the component's
    // own name (a civ's city, spy and civilopedia keys are made from its name, not its Type).
    const from = minted.filter((m) => tag.startsWith(`TXT_KEY_${m.type}`)).sort((a, b) => b.type.length - a.type.length)[0] ?? minted[0];
    if (owner && from && baseTypeClashes.get(owner)?.has(from.type)) continue;
    const named = from && MINTED_FIELD[from.kind] ? from : undefined;
    const key = `${owner ?? ''}|${named?.kind ?? ''}`;
    (groups.get(key) ?? groups.set(key, { owner, from: named ?? from, tags: [] }).get(key)!).tags.push(tag);
  }
  for (const { owner, from, tags } of groups.values()) {
    const c = project.components.find((x) => x.id === owner);
    const named = from && MINTED_FIELD[from.kind] ? from : undefined;
    const one = tags.length === 1;
    issues.push({
      severity: 'error',
      componentId: owner ?? null,
      field: (named && MINTED_FIELD[named.kind]) ?? 'name',
      message:
        `${quotedName(c?.name ?? 'This mod')}: ${named ? `its ${possessive(named.what ?? '')} name` : 'its name'} gives its text ${one ? 'a label' : 'labels'} ` +
        `(the ${one ? 'code' : 'codes'} the game files words under) that the game already uses for words of its own (Modders: ${andList(tags)}). ` +
        `The game keeps one text per label, so it would refuse all of this mod’s text, and every name and description in the mod would be missing. ` +
        nameClashFix({ what: named?.what, prefix, frozen: Boolean(c && from && mintedTypeFrozen(c, from)) }),
    });
  }
}

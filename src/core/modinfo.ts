/**
 * .modinfo writer — the manifest Civ V's mod browser reads. Browser-safe;
 * file MD5s are supplied by the caller (the export step computes real ones,
 * the GUI preview shows placeholders).
 */

import type { MapEntry } from './packPlan';
import { escapeXml } from './emit/xml';
import { plainMarks } from './gameFont';
import { writtenText } from './gameText';
import { cleanGuid, packageByGuid, requiredPackages } from './schema/packages';
import type { ModProperties, ModRelationship } from './types';

export interface ModinfoFileEntry {
  path: string;
  md5: string;
  importIntoVFS: boolean;
}

interface ModinfoInput {
  properties: ModProperties;
  maps?: MapEntry[];
  gameplay?: string[];
  reload?: readonly string[];
  files: ModinfoFileEntry[];
  /** Paths (in run order) for OnModActivated > UpdateDatabase. */
  updateDatabase: string[];
  /**
   * The GUIDs of the game's expansions and packs the mod requires (schema/packages.ts `requiredPackages`, from the
   * project's choices and what its parts need), in order: each a `<Dlc>` line leading `<Dependencies>`. The export
   * always gives them (build.ts, from its validation pass); left out, only the packages chosen as Always require.
   */
  packages?: readonly string[] | undefined;
}

const bool = (b: boolean) => (b ? '1' : '0');

/** The highest version a `.modinfo` can hold: the game keeps whole numbers in 32 bits, and JavaScript writes 1e21 as "1e+21". */
export const HIGHEST_VERSION = 2147483647;
/** What a rule's blank version boxes are written as. */
export const BLANK_LOWEST = 0;
export const BLANK_HIGHEST = 999;

/** The versions a rule accepts, as they are written: a blank box is its default. */
export function writtenRange(r: Pick<ModRelationship, 'minVersion' | 'maxVersion'>): { min: number; max: number } {
  return { min: r.minVersion ?? BLANK_LOWEST, max: r.maxVersion ?? BLANK_HIGHEST };
}

/** The versions every one of these rules accepts; `min` above `max` when no version fits them all. */
export function sharedRange(rules: readonly Pick<ModRelationship, 'minVersion' | 'maxVersion'>[]): { min: number; max: number } {
  const ranges = (rules.length ? rules : [{}]).map(writtenRange);
  return { min: Math.max(...ranges.map((r) => r.min)), max: Math.min(...ranges.map((r) => r.max)) };
}

/** The game modes the `.modinfo` claims: effects that run as a script take multiplayer and hot seat away (below). */
export function writtenGameModes(p: ModProperties, script: boolean): { singlePlayer: boolean; multiplayer: boolean; hotSeat: boolean } {
  return { singlePlayer: p.supportsSinglePlayer, multiplayer: p.supportsMultiplayer && !script, hotSeat: p.supportsHotSeat && !script };
}

/** A `<Mod>`/`<Dlc>` entry for a Dependencies/References/Blocks section. */
function relationshipEntry(r: ModRelationship): string {
  const { min, max } = writtenRange(r);
  // Trim the GUID before emitting: validation accepts a trimmed id, so a value
  // pasted with surrounding whitespace would otherwise be written verbatim and
  // no longer match the target mod/DLC, silently disabling the relationship.
  const id = escapeXml(r.id.trim());
  if (r.target === 'dlc') {
    return `\t\t<Dlc id="${id}" minversion="${min}" maxversion="${max}" />`;
  }
  return `\t\t<Mod id="${id}" minversion="${min}" maxversion="${max}" title="${escapeXml((r.title ?? '').trim())}" />`;
}

export function renderModinfo(input: ModinfoInput): string {
  const p = input.properties;
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="utf-8"?>');
  lines.push(`<Mod id="${escapeXml(p.guid.trim())}" version="${p.version}">`);
  lines.push('\t<Properties>');
  lines.push(`\t\t<Name>${escapeXml(plainMarks(p.name))}</Name>`);
  lines.push(`\t\t<Teaser>${escapeXml(plainMarks(p.teaser))}</Teaser>`);
  lines.push(`\t\t<Description>${escapeXml(plainMarks(writtenText(p.description)))}</Description>`);
  lines.push(`\t\t<Authors>${escapeXml(plainMarks(p.authors))}</Authors>`);
  lines.push(`\t\t<HideSetupGame>0</HideSetupGame>`);
  lines.push(`\t\t<AffectsSavedGames>${bool(p.affectsSavedGames)}</AffectsSavedGames>`);
  lines.push(`\t\t<MinCompatibleSaveVersion>0</MinCompatibleSaveVersion>`);
  // An effect that runs as a script (core/gameplay.ts) runs on each player's computer on its own, outside the game's
  // network messages, so the games of a multiplayer match could drift apart. A hot-seat game is one game on one computer,
  // where that cannot happen, but nobody has tried the scripts there. Such a mod claims neither.
  const modes = writtenGameModes(p, (input.gameplay?.length ?? 0) > 0);
  lines.push(`\t\t<SupportsSinglePlayer>${bool(modes.singlePlayer)}</SupportsSinglePlayer>`);
  lines.push(`\t\t<SupportsMultiplayer>${bool(modes.multiplayer)}</SupportsMultiplayer>`);
  lines.push(`\t\t<SupportsHotSeat>${bool(modes.hotSeat)}</SupportsHotSeat>`);
  lines.push(`\t\t<SupportsMac>1</SupportsMac>`);
  lines.push(`\t\t<ReloadAudioSystem>${bool(input.files.some((f) => f.importIntoVFS && /\.(wav|mp3|ogg)$/i.test(f.path)) || !!input.reload?.includes('audio'))}</ReloadAudioSystem>`);
  lines.push(`\t\t<ReloadLandmarkSystem>${bool(!!input.reload?.includes('Landmark'))}</ReloadLandmarkSystem>`);
  lines.push(`\t\t<ReloadStrategicViewSystem>${bool(!!input.reload?.includes('StrategicView'))}</ReloadStrategicViewSystem>`);
  lines.push(`\t\t<ReloadUnitSystem>${bool(!!input.reload?.includes('Unit'))}</ReloadUnitSystem>`);
  lines.push('\t</Properties>');

  // A modinfo section (Dependencies/References/Blocks): filled when it has
  // entries, self-closing when empty — matching how the game writes it.
  const section = (tag: string, entries: string[]) => {
    if (entries.length > 0) {
      lines.push(`\t<${tag}>`, ...entries, `\t</${tag}>`);
    } else {
      lines.push(`\t<${tag} />`);
    }
  };

  const rels = p.modRelationships ?? [];
  const byRelation = (relation: ModRelationship['relation']) => rels.filter((r) => r.relation === relation).map(relationshipEntry);

  // The expansions and packs it requires are dependencies too; they lead the section, each GUID as its package spells
  // it, followed by any authored mod/DLC dependencies. A rule naming a package already required is not written twice:
  // it is the package's Always require, and the versions such rules all accept are kept on the package's line.
  const guids = input.packages ?? requiredPackages(p, []).map((pkg) => pkg.guid);
  const required = new Set(guids.map(cleanGuid));
  const rulesFor = (guid: string) => rels.filter((r) => r.relation === 'dependency' && r.target === 'dlc' && cleanGuid(r.id) === cleanGuid(guid));
  const dependencies = [
    ...[...new Map(guids.map((g) => [cleanGuid(g), g])).values()].map((guid) => {
      const { min, max } = sharedRange(rulesFor(guid));
      return `\t\t<Dlc id="${escapeXml(guid)}" minversion="${min}" maxversion="${max}" />`;
    }),
    ...rels.filter((r) => r.relation === 'dependency' && !(r.target === 'dlc' && packageByGuid(r.id) && required.has(cleanGuid(r.id)))).map(relationshipEntry),
  ];
  section('Dependencies', dependencies);
  section('References', byRelation('reference'));
  section('Blocks', byRelation('block'));

  lines.push('\t<Files>');
  for (const f of input.files) {
    lines.push(`\t\t<File md5="${f.md5}" import="${f.importIntoVFS ? '1' : '0'}">${escapeXml(f.path)}</File>`);
  }
  lines.push('\t</Files>');

  lines.push('\t<Actions>');
  if (input.updateDatabase.length > 0) {
    lines.push('\t\t<OnModActivated>');
    for (const path of input.updateDatabase) {
      lines.push(`\t\t\t<UpdateDatabase>${escapeXml(path)}</UpdateDatabase>`);
    }
    lines.push('\t\t</OnModActivated>');
  }
  lines.push('\t</Actions>');
  const gameplay = (input.gameplay ?? []).map(file => ({
    type: 'InGameUIAddin', file, name: p.name + ' gameplay', description: 'What this mod does while a game is played',
  }));
  section('EntryPoints', [...(input.maps ?? []), ...gameplay].map(m =>
    `\t\t<EntryPoint type="${m.type}" file="${escapeXml(m.file)}">\n\t\t\t<Name>${escapeXml(plainMarks(m.name))}</Name>\n\t\t\t<Description>${escapeXml(plainMarks(m.description))}</Description>\n\t\t</EntryPoint>`));
  lines.push('</Mod>');
  lines.push('');
  return lines.join('\n');
}

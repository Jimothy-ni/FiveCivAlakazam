/**
 * The game's expansions and downloadable packs a mod can require: one table of
 * their names and GUIDs, and what a project requires of them.
 *
 * Each package's GUID is written exactly as its `Assets/DLC/<folder>/<name>.Civ5Pkg` spells it, without the braces
 * (several in mixed case, Gods and Kings' `…-4e1b-…` too: whether the game compares
 * them ignoring case is not known). `label` is the words the generated catalogues give an item that ships with it
 * (`requiresPackage`, tools/generate-civ5db.mjs: which packages define it, read from the game's files,
 * docs/reference/civ5db/PackageTypes.tsv); tests/needed-packages.test.ts checks every label the catalogues use is here.
 *
 * How the game loads a package (its .Civ5Pkg): it lists GameData files and its Gameplay folder, no UpdateDatabase
 * actions; a file of the same name in a package of higher Priority (Gods & Kings 100, Brave New World 200) replaces
 * the lower one when both are installed (tools/extract-civ5-packages.mjs).
 *
 * A package a mod requires is written as a `<Dlc>` line in the .modinfo's `<Dependencies>`: the game's Mods screen
 * then refuses to enable the mod without it ("missing dependencies"), instead of loading it with silent holes
 * (References are not Dependencies). Never in `<References>`: the game's own packages always load before mods, so
 * an order means nothing.
 *
 * Browser-safe.
 */

import type { ModProperties, PackageChoice, PackageId } from '../types';

export interface DlcPackage {
  id: PackageId;
  /** The words the generated catalogues give an item that ships with it ("Spain & Inca DLC"). */
  label: string;
  /** Its name in words, as players know it. */
  name: string;
  guid: string;
  kind: 'expansion' | 'civPack' | 'wondersPack';
}

/** In the order the .modinfo lists them: the expansions first, as the app always wrote them. */
export const DLC_PACKAGES: readonly DlcPackage[] = [
  { id: 'godsAndKings', label: 'Gods & Kings expansion', name: 'Gods and Kings', guid: '0E3751A1-F840-4e1b-9706-519BF484E59D', kind: 'expansion' },
  { id: 'braveNewWorld', label: 'Brave New World expansion', name: 'Brave New World', guid: '6DA07636-4123-4018-B643-6575B4EC336B', kind: 'expansion' },
  { id: 'mongolia', label: 'Mongolia DLC', name: 'Mongolia (Genghis Khan)', guid: '293C1EE3-1176-44f6-AC1F-59663826DE74', kind: 'civPack' },
  { id: 'spainInca', label: 'Spain & Inca DLC', name: 'Spain and Inca', guid: 'B685D5DE-7CCA-4e75-81B4-2F60754E6330', kind: 'civPack' },
  { id: 'polynesia', label: 'Polynesia DLC', name: 'Polynesia', guid: 'ECF7C605-BA11-4CAC-8D80-D71306AAC471', kind: 'civPack' },
  { id: 'denmark', label: 'Denmark DLC', name: 'Denmark (the Vikings)', guid: 'B3030D39-C0D8-4bc7-91B1-7AD1CAF585AB', kind: 'civPack' },
  { id: 'korea', label: 'Korea DLC', name: 'Korea', guid: '112C22B2-5308-42b6-B734-171CCAB3037B', kind: 'civPack' },
  { id: 'babylon', label: 'Babylon DLC', name: 'Babylon (Nebuchadnezzar II)', guid: '7459BA32-5764-44ae-8E95-01AD0E0EFD48', kind: 'civPack' },
  { id: 'wonders', label: 'Wonders of the Ancient World DLC', name: 'Wonders of the Ancient World', guid: 'BBB0D085-A0B1-4475-B007-3E549CF3ADC3', kind: 'wondersPack' },
];

export const PACKAGE_IDS: ReadonlySet<string> = new Set(DLC_PACKAGES.map((p) => p.id));
export const PACKAGE_CHOICES: readonly PackageChoice[] = ['auto', 'require', 'dontRequire'];

/** An id as this app stores its own: upper case, no braces, no spaces around. */
export const cleanGuid = (id: string) => id.trim().replace(/[{}]/g, '').toUpperCase();

export function packageById(id: PackageId): DlcPackage {
  return DLC_PACKAGES.find((p) => p.id === id)!;
}

/** A catalogue label as it is shown: "Gods and Kings expansion", with "and" as in the package's name. */
export const packageWords = (label: string): string => label.replace(/ & /g, ' and ');

/** The package a catalogue label names ("Spain & Inca DLC"), or undefined for one this table does not know. */
export function packageByLabel(label: string): DlcPackage | undefined {
  return DLC_PACKAGES.find((p) => p.label === label);
}

/**
 * Labels of content more than one package ships (tools/generate-civ5db.mjs packageLabelOf, from the game's own files):
 * Brave New World defines again much of what Gods & Kings and the packs added (its *_Inherited_Expansion2.xml: the
 * Great Admiral, every pantheon, Ethiopia, the Statue of Zeus), and Gods & Kings has Spain (so a Gods & Kings owner
 * has Spain without the Spain and Inca pack; moot while Brave New World is required). Such a label is
 * "Gods & Kings or Brave New World expansion", or the labels joined by " or ".
 */
const EITHER: Readonly<Record<string, readonly PackageId[]>> = {
  'Gods & Kings or Brave New World expansion': ['braveNewWorld', 'godsAndKings'],
};

/**
 * Every package that has the content a catalogue label names, Brave New World first (the app is built on it), then in
 * the table's order; empty for a label this table does not know.
 */
export function packagesForLabel(label: string): DlcPackage[] {
  const either = EITHER[label];
  if (either) return either.map(packageById);
  const parts = label.split(' or ').map(packageByLabel);
  if (parts.some((x) => !x)) return [];
  return (parts as DlcPackage[]).sort((a, b) => Number(b.id === 'braveNewWorld') - Number(a.id === 'braveNewWorld') || DLC_PACKAGES.indexOf(a) - DLC_PACKAGES.indexOf(b));
}

/** The package with this GUID (in any case, with or without braces), or undefined. */
export function packageByGuid(guid: string): DlcPackage | undefined {
  const clean = cleanGuid(guid);
  return DLC_PACKAGES.find((p) => cleanGuid(p.guid) === clean);
}

/**
 * What the project chose for a package: its stored choice (Automatic when none), but Always require when a rule under
 * "If this mod needs another mod" already names it as needed, so the warning and the .modinfo agree with that rule
 * (such a rule was written and still warned).
 */
export function packageChoice(props: Pick<ModProperties, 'packages' | 'modRelationships'>, id: PackageId): PackageChoice {
  if (handRequired(props).has(id)) return 'require';
  return props.packages?.[id] ?? 'auto';
}

/** The packages a hand-made rule names as needed (a dependency on a download with a known GUID). */
export function handRequired(props: Pick<ModProperties, 'modRelationships'>): Set<PackageId> {
  const out = new Set<PackageId>();
  for (const r of props.modRelationships ?? []) {
    if (r.relation !== 'dependency' || r.target !== 'dlc') continue;
    const known = packageByGuid(r.id ?? '');
    if (known) out.add(known.id);
  }
  return out;
}

/** One thing in the mod that needs a package: where it is (for "Go to") and what it is, in words. */
export interface PackageReason {
  /** The item that needs it; null for the mod as a whole (the app writes Brave New World's tables). */
  componentId: string | null;
  /** The box that names it (its field key), when the check knows it. */
  field?: string | undefined;
  /** "Atlantis: its leader scene (Netherlands)". */
  words: string;
  /** Other packages that ship it too, one of which could be required instead (the .modinfo cannot say "either"). */
  instead?: PackageId[] | undefined;
}

export interface PackageNeed {
  package: DlcPackage;
  reasons: PackageReason[];
}

/**
 * The packages the mod requires, in the .modinfo's order: each chosen as Always require, and each left Automatic that
 * something in the mod needs. A package chosen as Don't require is never required, whatever needs it.
 */
export function requiredPackages(props: Pick<ModProperties, 'packages' | 'modRelationships'>, needs: readonly PackageNeed[]): DlcPackage[] {
  const needed = new Set(needs.filter((n) => n.reasons.length > 0).map((n) => n.package.id));
  return DLC_PACKAGES.filter((p) => {
    const choice = packageChoice(props, p.id);
    return choice === 'require' || (choice === 'auto' && needed.has(p.id));
  });
}

/**
 * What players need to run the mod, in words: Civilization V, and each
 * expansion and pack it requires (from the project's choices and what its parts need).
 */
export function playersNeedWords(properties: Pick<ModProperties, 'packages' | 'modRelationships'>, needs: readonly PackageNeed[]): string {
  const names = requiredPackages(properties, needs).map((pkg) => pkg.name);
  return names.length ? `Civilization V with ${names.join(', ')}` : 'Civilization V (no expansion or pack)';
}

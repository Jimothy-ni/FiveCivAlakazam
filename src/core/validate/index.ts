/**
 * Pre-build validation. Errors block export; warnings are shown but allowed.
 * The goal is that anything that exports without errors loads in-game without
 * crashing or silently failing.
 *
 * This orchestrator runs the project-wide and per-component common checks, then
 * dispatches to one validator per component kind (./validate<Kind>). The shared
 * check helpers and validation context live in ./shared.
 */

import { planPack } from '../packPlan';
import { plural, withArticle, messageHead, quotedName } from '../format';
import type { LinkedEdit, ModComponent, ModProject, ModProperties, ModRelationship, NewComponent, PackageId, ValidationIssue } from '../types';
import { assetKey, isNew, isTweak, textKey } from '../types';
import { componentTypeName, hasTypeFragment, mintedTypes, normalizeTypePrefix, type MintedType } from '../ids';
import { BASE_TECH_TYPES, baseTypeInTable } from '../schema/catalog';
import { DLC_PACKAGES, cleanGuid, handRequired, packageByGuid, packageChoice, packagesForLabel, packageWords, requiredPackages, type DlcPackage, type PackageNeed, type PackageReason } from '../schema/packages';
import type { V } from './shared';
import { COMPONENT_DEFS, validateComponent } from '../registry';
import { audioPlaceLabel, audioPlaces } from '../art/audio';
import { isWorldWonderEdit } from '../wonderPicture';
import { ARTIFACT } from '../schema/greatWorks';
import { strayParts } from '../schema/areas';
import { layoutWords, nameLabelOf } from '../schema/editorLayout';
import { tweakTargetInfo } from '../schema/tweaks';
import { validateGeneratorFields } from './validateGeneratorFields';
import { MINTED_FIELD, mintedTypeFrozen, nameClashFix, pairKey, whichToRename, validateOutputCollisions } from './collisions';
import type { GeneratedMod } from '../generate';
import { generationLoopsThroughBase } from '../generate/order';
import { longestExportNamePart, MAX_NAME_PART_BYTES, modinfoFileName, seemsBlank } from '../exportNames';
import { isWindowsReservedName } from '../vendor/modules/safe-path';
import { fileNameLengthIssues } from './fileNameLengths';
import { validateTechGraph } from './graph';
import { nameArticleIssues } from './nameArticles';
import { validateTranslations } from './translations';
import { validateFontLetters } from './fontLetters';
import { generateMod } from '../generate';
import { validateReadiness } from './validateReadiness';
import { validateChildRows } from './childRows';
import { validateNeededPackages } from './neededPackages';
import { otherModRuleWarnings, validateOtherModSettings } from './otherMods';
import { overlappingChanges } from './overlappingChanges';
import { itemRuleIssues } from './itemRules';
import { lookAlikeAndUpgradeIssues } from './lookAlikes';
import { viewContext } from '../itemView';
import { characterProblem, printable } from './characters';
import { clashMessage, keyboardShortcutReport } from '../keyboardShortcuts';
import { HIGHEST_VERSION, sharedRange, writtenGameModes, writtenRange } from '../modinfo';
import { hasScriptEffects } from '../gameplay';
import { PLURAL_NAME_FIELD } from '../pluralName';


/** The project generated; undefined, with an error saying so, when it cannot be: what it would write is then not checked. */
function generatedOrSaid(project: ModProject, issues: ValidationIssue[]): GeneratedMod | undefined {
  try {
    return generateMod(project);
  } catch (err) {
    issues.push({ severity: 'error', componentId: null, message: `The mod’s files could not be made, so they could not be checked either (${err instanceof Error ? err.message : String(err)}). Undo your last change, or look for a value of the wrong kind in it.` });
    return undefined;
  }
}

/**
 * The mod name becomes the export folder and the .modinfo file name (see
 * build.ts). Names Windows cannot create, or that push file paths past its
 * limit, break the mod for Windows players even when it works here.
 */
function validateModName(name: string, issues: ValidationIssue[], version: number): void {
  if (!name.trim()) return;
  const err = (message: string) => issues.push({ severity: 'error', componentId: null, field: 'name', message });
  // A name part longer than any filesystem allows cannot be written in any folder: an error, not the path-length
  // warning below. Counted in bytes with the export's own scratch names (exportNames.ts).
  const longest = longestExportNamePart({ name, version });
  if (longest > MAX_NAME_PART_BYTES) {
    err(
      `The mod name is too long to be a folder name. Shorten it in Mod properties by about ${longest - MAX_NAME_PART_BYTES === 1 ? '1 letter' : `${longest - MAX_NAME_PART_BYTES} letters`}. Letters outside A to Z take up more room than plain ones.`
    );
  }
  if (isWindowsReservedName(modinfoFileName({ name: name.trim() }))) {
    err(`${quotedName(name)} is a name Windows keeps for a device, so the mod’s files cannot be created there. Choose another mod name in Mod properties.`);
  }
  if (/[. ]$/.test(name)) {
    err(`The mod name ends with a ${name.endsWith('.') ? 'full stop' : 'space'}, which Windows drops from file names, so the mod’s files would not match its name. Remove it in Mod properties.`);
  }
}

export function validateProject(
  project: ModProject,
  /** The project's generated output, when the caller already has it (the live analysis); otherwise it is generated here. */
  generated?: GeneratedMod
): ValidationIssue[] {
  return validateProjectWithNeeds(project, generated).issues;
}

/**
 * The game's expansions and packs the mod needs, each with the things that need it.
 * Collected by the same checks that warn about a part a player without the package lacks (`checkPackage`), in the same
 * pass, so a warning and a requirement never disagree.
 */
export function packageNeeds(project: ModProject, generated?: GeneratedMod): PackageNeed[] {
  return validateProjectWithNeeds(project, generated).needs;
}

/** {@link validateProject} and {@link packageNeeds} from one pass. */
export function validateProjectWithNeeds(project: ModProject, generated?: GeneratedMod): { issues: ValidationIssue[]; needs: PackageNeed[] } {
  const issues: ValidationIssue[] = [];
  const p = project.properties;

  if (seemsBlank(p.name)) {
    issues.push({ severity: 'error', componentId: null, field: 'name', message: 'The mod needs a name (Mod properties).' });
  }
  // What the .modinfo writes of the mod (its writer drops a character a text cannot hold): the one check (./characters.ts).
  for (const [field, box, oneLine] of [
    ['name', 'Mod name', true],
    ['teaser', 'One-line summary', true],
    ['description', 'Description', false],
    ['authors', 'Your name (author)', true],
  ] as const) {
    const value = p[field];
    // The mod's name is also its folder's and its files' (build.ts), which Windows refuses any control character in.
    const problem = typeof value === 'string' ? characterProblem(box, value, oneLine, field === 'name') : undefined;
    if (problem) issues.push({ severity: 'error', componentId: null, field, message: `Mod properties: ${problem}` });
  }
  if (!p.guid) {
    issues.push({ severity: 'error', componentId: null, field: 'guid', message: `The mod has no mod id, which the game needs to know it by. ${MAKE_ID}` });
  } else if (!GUID_RE.test(p.guid.trim())) {
    // The game matches mods, saves and dependencies by this id; one that is not
    // a GUID makes a .modinfo the mod browser cannot use.
    issues.push({
      severity: 'error',
      componentId: null,
      field: 'guid',
      message: `The mod id “${printable(p.guid)}” is damaged in the project’s file, so the game could not use it. ${MAKE_ID}`,
    });
  }
  validateModName(p.name, issues, p.version);
  if (!Number.isInteger(p.version) || p.version < 1 || p.version > HIGHEST_VERSION) {
    issues.push({ severity: 'error', componentId: null, field: 'version', message: `Mod version must be a positive whole number, at most ${HIGHEST_VERSION}. Change it in Mod properties.` });
  }
  const script = hasScriptEffects(project);
  if (!Object.values(writtenGameModes(p, script)).some(Boolean)) {
    issues.push({
      severity: 'error',
      componentId: null,
      field: 'supportsSinglePlayer',
      message:
        'Mod properties: the mod supports no kind of game, so nobody could play with it. ' +
        (script
          ? 'It has effects that run as a small script, so 5CAM marks it for single player only. Tick Single player under “Game modes it supports”.'
          : 'Tick Single player, or another box, under “Game modes it supports”.'),
    });
  }
  if (project.pack) {
    const plan = generated?.pack ?? planPack(project);
    // A problem with one file names it (`file:<name>`): its "Go to" opens that file's row under Maps and media.
    for (const { severity, message, file } of [...plan.issues.filter((i) => i.severity === 'warning'), ...plan.issues.filter((i) => i.severity === 'error')]) {
      issues.push({ severity, componentId: null, page: 'page:media', message, ...(file ? { field: `file:${file}` } : {}) });
    }
  }
  if (project.components.length === 0 && !project.pack?.files?.length) {
    issues.push({ severity: 'warning', todo: true, componentId: null, message: 'Your mod has no parts yet, so the exported mod will do nothing.' });
  } else if (!p.affectsSavedGames) {
    // Every component this app emits adds or edits gameplay-database rows, so
    // the mod alters the running game's data and belongs in the save. Civ V
    // can disable or mishandle a mod whose save-compatibility flag does not
    // match what it changes.
    issues.push({
      severity: 'warning',
      componentId: null,
      field: 'affectsSavedGames',
      message:
        `“Games saved with this mod need it to load” is not ticked, but this mod changes the game (${plural(project.components.length, 'part', 'parts')}). ` +
        `The game can turn such a mod off or handle it wrongly. Tick it in Mod properties, under “Saved games”.`,
    });
  }
  // What players read about it in the Mods screen. A project from before 0.6.0 may still hold the words it was created with.
  if (project.components.length > 0 || project.pack?.files?.length) {
    const [summary, description] = [p.teaser, p.description].map((words) => !!words?.trim() && !/^.* — created with FiveCivAlakazam\.$/.test(words.trim()));
    if (!summary || !description) {
      const missing = summary ? 'description' : description ? 'one-line summary' : 'summary or description';
      issues.push({
        severity: 'warning',
        componentId: null,
        field: summary ? 'description' : 'teaser',
        todo: true,
        message: `The mod has no ${missing} of its own, so the game’s Mods screen does not say what it does. Write ${summary || description ? 'it' : 'them'} in Mod properties.`,
      });
    }
  }

  validateModRelationships(project, issues);

  const seenTypes = new Map<string, string>();
  /** Pairs of components already reported for sharing a Type; their file and text clashes follow from it. */
  const typeClashPairs = new Set<string>();
  const media = new Map(project.assets.map((a) => [a.id, a]));
  const assetIds = new Set(project.assets.filter((a) => !/\.(wav|pack)$/.test(a.fileName)).map((a) => a.id));
  const prefix = normalizeTypePrefix(p.typePrefix);
  if (p.typePrefix?.trim() && !prefix) {
    issues.push({
      severity: 'warning',
      componentId: null,
      field: 'typePrefix',
      message: hasTypeFragment(p.typePrefix)
        ? `The identifier prefix “${printable(p.typePrefix)}” is not used: 5CAM keeps the word “Unnamed” for itself. Type another prefix, or leave the box empty.`
        : `The identifier prefix “${printable(p.typePrefix)}” is not used: it needs a letter A to Z or a digit, because it goes into the names the game knows this mod’s things by, which hold no others. Players never see it. Type another prefix, or leave the box empty.`,
    });
  }

  // The project-wide prefix namespaces every generated Type. Once it has been
  // baselined (freezeDatabaseIds records frozenTypePrefix when the project first
  // gains content), changing it silently rewrites the identity of every
  // component — breaking existing saves and any mod that depends on this one. A
  // deliberate change goes through rebaselineTypePrefix; an accidental one is
  // blocked here.
  if (p.frozenTypePrefix !== undefined && prefix !== p.frozenTypePrefix) {
    const show = (x: string) => x || 'none';
    issues.push({
      severity: 'error',
      componentId: null,
      code: 'prefix-changed',
      field: 'typePrefix',
      message:
        `The mod’s identifier prefix changed from “${show(p.frozenTypePrefix)}” to “${show(prefix)}”. ` +
        `This changes the name the game knows every part by, which breaks games saved with this mod. ` +
        `In Mod properties, choose “Restore ${p.frozenTypePrefix || 'no prefix'}”, or “Keep the new prefix” if you want the game to treat this as a different mod.`,
    });
  }

  // A new component's Types must be new to the game: every table a component
  // adds a row to has a unique Type column, so an insert that reuses a
  // base-game Type is rejected — and with it the rest of that file. Tweaks are
  // exempt — editing a base row in place is the point.
  /** Per component, its Types the base game uses: the output pass leaves out game text-key clashes made from them, which the same fix clears. */
  const baseTypeClashes = new Map<string, Set<string>>();
  const checkBaseCollision = (c: ModComponent, minted: MintedType) => {
    if (baseTypeInTable(minted.table, minted.type)) {
      (baseTypeClashes.get(c.id) ?? baseTypeClashes.set(c.id, new Set()).get(c.id)!).add(minted.type);
      const label = minted.what ? `its ${minted.what}` : 'this';
      issues.push({
        severity: 'error',
        componentId: c.id,
        field: MINTED_FIELD[minted.kind] ?? 'name',
        message:
          `${quotedName(c.name)}: ${label} would have a game name the base game already uses (Modders: ${minted.type}). The game keeps one thing per name, so it would refuse this one and the rest of its file. ` +
          (mintedTypeFrozen(c, minted)
            ? nameClashFix({ what: MINTED_FIELD[minted.kind] ? minted.what : undefined, prefix, frozen: true })
            : prefix
              ? `Rename it so its name differs from the game’s own.`
              : `Set an identifier prefix in Mod properties (or rename it) so everything this mod adds gets names of its own.`),
      });
    }
  };

  // Identifiers introduced by this project, valid as references elsewhere in it.
  const projectTechTypes = new Set(
    project.components.filter((c) => isNew(c, 'technology')).map((c) => componentTypeName('technology', c, prefix))
  );
  const projectEraTypes = new Set(project.components.filter((c) => isNew(c, 'era')).map((c) => componentTypeName('era', c, prefix)));
  const knownTech = (t: string) => BASE_TECH_TYPES.has(t) || projectTechTypes.has(t);
  // The new items this project makes, by Type, so one can be based on another (a promotion on a promotion).
  const projectItemByType = new Map<string, NewComponent>();
  for (const c of project.components) {
    if (!isTweak(c)) {
      const t = componentTypeName(c.area, c, prefix);
      if (!projectItemByType.has(t)) projectItemByType.set(t, c);
    }
  }

  /** Per package, the things in the mod that need it (packageNeeds), in the order they are checked. */
  const needs = new Map<PackageId, PackageReason[]>();
  /**
   * A part of the mod (a base to copy, a borrowed look, a list row, a changed game item) that ships with an expansion
   * or pack: the mod requires that package (it is a reason in packageNeeds), unless the user chose not to require it,
   * which is said here as a warning, as is a package this app does not know.
   */
  const checkPackage = (componentId: string, name: string, what: string, pkg: string | null, field?: string, consequence?: string) => {
    if (!pkg) return;
    // Content either of two packages ships (Gods & Kings' shared content, which Brave New World has too) is a reason
    // for the one already required, else the first left Automatic; a warning only when every one is turned off.
    const any = packagesForLabel(pkg);
    const choiceOf = (x: DlcPackage) => packageChoice(p, x.id);
    const known = any.find((x) => choiceOf(x) === 'require') ?? any.find((x) => choiceOf(x) === 'auto') ?? any[0];
    if (known) {
      const reasons = needs.get(known.id) ?? needs.set(known.id, []).get(known.id)!;
      // A .modinfo cannot say "either": a reason Automatic gives to one of two packages names the other, so a player of
      // only that one is not locked out by choice (Spain: Gods and Kings, or the Spain and Inca pack). Not for Brave New
      // World, which the app requires anyway.
      const others = choiceOf(known) === 'auto' && known.id !== 'braveNewWorld' ? any.filter((x) => x !== known) : [];
      const instead = others.length ? ` (or ${others.map((x) => x.name).join(' or ')}: choose Always require there instead)` : '';
      reasons.push({ componentId, ...(field ? { field } : {}), words: `${name.trim() || 'Unnamed'}: ${what}${instead}`, ...(others.length ? { instead: others.map((x) => x.id) } : {}) });
      if (choiceOf(known) !== 'dontRequire') return;
    }
    const fails = consequence ?? 'the game has no such thing and this part of the mod does not work';
    const names = any.map((x) => x.name).join(' or ');
    issues.push({
      severity: 'warning',
      componentId,
      ...(field ? { field } : {}),
      message: known
        ? `${quotedName(name)}: ${what} comes with ${names}, which you chose not to require (Mod properties, What players need): for players without it, ${fails}.` +
          ' Choose Automatic there to require it, or base it on something that needs no expansion or pack.'
        : `${quotedName(name)}: ${what} comes with the ${packageWords(pkg)}, which 5CAM does not know: for players without it, ${fails}. Base it on something the game has without it.`,
    });
  };

  // Every Type this project adds, by table, so a column that names a Type (a
  // tweak's PrereqTech, a policy's PolicyBranchType) can point at either.
  const projectTypesByTable = new Map<string, Set<string>>();
  for (const c of project.components) {
    for (const m of mintedTypes(c, prefix)) {
      (projectTypesByTable.get(m.table) ?? projectTypesByTable.set(m.table, new Set()).get(m.table)!).add(m.type);
    }
  }
  const civIds = new Set(project.components.filter((c) => isNew(c, 'civilization')).map((c) => c.id));

  const v: V = {
    issues,
    prefix,
    assetIds,
    knownTech,
    projectItemByType,
    projectEraTypes,
    checkPackage,
    project,
    projectTypesByTable,
    isProjectCiv: (id) => civIds.has(id),
    // One index and memo of item views for the whole pass (src/core/itemView.ts).
    views: viewContext(project, prefix),
  };

  for (const c of project.components) {
    const pluralName: unknown = c.namePlural;
    if (pluralName !== undefined && typeof pluralName !== 'boolean') {
      issues.push({ severity: 'error', componentId: c.id, field: PLURAL_NAME_FIELD, message: `${quotedName(printable(c.name))}: “This name is plural” holds a value that is not Yes or No. Tick or untick it again.` });
    }
    if (!c.name.trim()) {
      issues.push({ severity: 'error', componentId: c.id, field: 'name', message: 'This part has no name. Give it a name.' });
      continue;
    }
    // Any name a player can see will do: one with no letter A to Z or digit gets its game name from its id (ids.ts).
    if (seemsBlank(c.name)) {
      issues.push({ severity: 'error', componentId: c.id, field: 'name', message: 'This part’s name holds only invisible characters, so players would see no name. Type one they can see.' });
    }
    // Its names are one line each: no character a text cannot hold, nor a tab or line break (./characters.ts).
    {
      const words = layoutWords(c.area, isTweak(c) ? 'change' : 'new');
      const name = (field: string, box: string, value: unknown) => {
        const problem = typeof value === 'string' ? characterProblem(box, value, true) : undefined;
        if (problem) issues.push({ severity: 'error', componentId: c.id, field, message: `${quotedName(printable(c.name))}: ${problem}` });
      };
      name('name', nameLabelOf(c, words.name?.label ?? 'Name'), c.name);
      if (isNew(c, 'civilization')) {
        for (const l of words.linked) if (l.part === 'name') name(l.key, l.label, c.ext[l.of]?.name);
        // (Its city and spy names are list words: validate/childRows.ts checks them, one line each.)
      }
    }

    // Every Type the component adds (its own, plus a civ's leader, ability and
    // colours, a class, a build action) must be new to the project and to the
    // game. Tweaks add none; two tweaks writing one file are caught by the
    // output collision pass, which compares the real file paths (a stand-in
    // from the display name falsely clashed after a rename and reuse).
    const minted: MintedType[] = isTweak(c) ? [] : mintedTypes(c, prefix);
    for (const m of minted) {
      const clash = seenTypes.get(m.type);
      if (clash) {
        const other = project.components.find((x) => x.id === clash);
        const renamed = other && whichToRename(project, other.id, c.id) === other.id ? other : c;
        const whose = m.what ? `${quotedName(c.name)}: its ${m.what}` : quotedName(c.name);
        issues.push({
          severity: 'error',
          componentId: c.id,
          field: MINTED_FIELD[m.kind] ?? 'name',
          message:
            `${whose} would have the same game name as ${other && other.id !== c.id ? quotedName(other.name) : 'another part'} (Modders: ${m.type}). ` +
            (m.what ? `Rename the ${m.what}.` : other && other.id !== c.id ? `Rename ${quotedName(renamed.name)}.` : 'Rename it.'),
        });
        typeClashPairs.add(pairKey(c.id, clash));
      } else {
        seenTypes.set(m.type, c.id);
      }
      if (m.table) checkBaseCollision(c, m);
    }

    validateNeededPackages(v, c);
    validateComponent(v, c);
    for (const { place, label } of audioPlaces(c.area, isTweak(c) ? 'existing' : 'new')) {
      const id = c.assets[place];
      if (!id) continue;
      const recording = media.get(id);
      const error = (problem: string) => issues.push({ severity: 'error', componentId: c.id, field: assetKey(place), message: `${messageHead(c.name)}${label} ${problem}` });
      if (!recording) error('is missing from the project. Import it again or remove it.');
      else if (recording.fileName !== `${id}.wav` || !/^[a-zA-Z0-9_-]+$/.test(id) || typeof recording.duration !== 'number' || !Number.isFinite(recording.duration) || recording.duration <= 0) {
        error('needs a sound file. Import it again or remove it.');
      }
      if (isNew(c, 'building') && !isWorldWonderEdit(c)) error('plays only for a world wonder. Make this a world wonder or remove the recording.');
      if (isNew(c, 'greatWork') && c.columns.GreatWorkClassType === ARTIFACT) error('cannot play for an artifact. Choose another kind or remove the recording.');
    }
    // Words for a text its area does not have, and an image at a place it has none (a hand edit or another version),
    // are not written: said, with a field the editor shows with Remove (core/schema/areas.ts strayParts).
    {
      const stray = strayParts(c);
      const what = isTweak(c) ? withArticle(tweakTargetInfo(c.area).noun) : withArticle(COMPONENT_DEFS[c.area].label.toLowerCase());
      const table = isTweak(c) ? (c.area === 'defines' ? 'Defines' : tweakTargetInfo(c.area).table) : undefined;
      for (const column of stray.texts) {
        issues.push({ severity: 'warning', componentId: c.id, field: textKey(column), message: `${messageHead(c.name)}it holds new words for a text ${what} does not have here (Modders: ${table ? `${table}.` : ''}${column}), left by a hand edit or another version of 5CAM; they are not written. Remove them.` });
      }
      for (const place of stray.assets) {
        const recording = audioPlaceLabel(place);
        const holds = recording ? `a recording for “${recording}”, which ${what} does not have` : `a picture that ${what} has no place for (Modders: ${place})`;
        issues.push({ severity: 'warning', componentId: c.id, field: assetKey(place), message: `${messageHead(c.name)}it holds ${holds}, left by a hand edit or another version of 5CAM; it is not written. Remove it.` });
      }
    }
    // A text of only spaces: a new item's is written as it is, so the game shows nothing there;
    // a change's is not written (the game keeps its own). The preview and the catalogue count a new item's as written.
    {
      const words = layoutWords(c.area, isTweak(c) ? 'change' : 'new');
      const ext = c.ext as { leader?: LinkedEdit; ability?: LinkedEdit };
      const spaces = (w: unknown) => typeof w === 'string' && w !== '' && w.trim() === '';
      const said = isTweak(c) ? 'so it is not written and the game keeps its own' : 'so the game will show nothing there';
      const warn = (key: string, label: string) =>
        issues.push({ severity: 'warning', componentId: c.id, field: key, message: `${messageHead(c.name)}its ${label} is only spaces, ${said}. Write words, or empty the box.` });
      for (const [column, box] of words.texts) if (spaces(c.texts[column])) warn(box.key, box.label);
      for (const l of words.linked) if (l.part !== 'name' && spaces(ext[l.of]?.texts[l.part.text])) warn(l.key, l.label);
      // Its texts (several lines allowed): no character a text cannot hold (./characters.ts), with Go to on the box.
      const bad = (key: string, label: string, w: unknown) => {
        const problem = typeof w === 'string' ? characterProblem(label, w, false) : undefined;
        if (problem) issues.push({ severity: 'error', componentId: c.id, field: key, message: `${quotedName(printable(c.name))}: ${problem}` });
      };
      for (const [column, w] of Object.entries(c.texts ?? {})) bad(textKey(column), words.texts.get(column)?.label ?? column, w);
      for (const l of words.linked) if (l.part !== 'name') bad(l.key, l.label, ext[l.of]?.texts[l.part.text]);
    }
    validateGeneratorFields(v, c, project);
    validateChildRows(v, c);
    // What it sets of other mods' settings.
    validateOtherModSettings(v, c);
    // Game rules written once over the item as it ends, for new items and changes alike (./itemRules).
    issues.push(...itemRuleIssues(c, v.views!));
    // Two things easily missed in a new civilization: a look-alike of a game unique, an upgrade that changes kind.
    issues.push(...lookAlikeAndUpgradeIssues(c, v.views!));
    issues.push(...nameArticleIssues(c));
    validateReadiness(v, c, project);
  }

  // Keyboard shortcuts: a key of this mod's that another action can be live with, on
  // its key box. Worked out once per project, shared with the summary in Mod properties (core/keyboardShortcuts.ts).
  for (const clash of keyboardShortcutReport(project).clashes) {
    issues.push({ severity: 'warning', componentId: clash.owner.componentId, field: clash.owner.field, message: clashMessage(clash, project) });
  }

  issues.push(...overlappingChanges(project));
  validateTechGraph(project, prefix, issues);
  // A loop of file order through a base: the derived item's own row could be lost (generate/order.ts).
  for (const loop of generationLoopsThroughBase(project.components, prefix)) {
    const [first, ...rest] = loop;
    issues.push({
      severity: 'error',
      componentId: first!.id,
      field: 'row',
      message: `${quotedName(first!.name)} is based on an item that, through ${rest.map((x) => quotedName(x.name)).join(', ')}, needs it first: no order of the mod’s files writes both, so one of them could be lost. Base it on another item, or remove the entry that names it.`,
    });
  }
  // Generated once for the checks that read the output (the live analysis passes its own).
  const output = generated ?? generatedOrSaid(project, issues);
  const outputs = output ? validateOutputCollisions(project, issues, typeClashPairs, output, baseTypeClashes) : [];
  // Words in other languages (./translations.ts), checked against the texts each item writes.
  validateTranslations(project, output, issues);
  validateFontLetters(project, issues);
  // Names too long for the files made from them, on the paths themselves (./fileNameLengths.ts).
  issues.push(...fileNameLengthIssues(project, outputs));

  // The app itself writes tables and columns only Brave New World has (Civilization_SpyNames, Great Work slots, …), so
  // every mod it makes needs Brave New World, whatever its parts are: Automatic always requires it (a format-11 file
  // with no choices too). Turned off, the mod may not load for players without it, said plainly.
  {
    (needs.get('braveNewWorld') ?? needs.set('braveNewWorld', []).get('braveNewWorld')!).unshift({ componentId: null, words: BNW_TABLES });
    if (packageChoice(p, 'braveNewWorld') === 'dontRequire') {
      issues.push({
        severity: 'warning',
        componentId: null,
        field: 'packages.braveNewWorld',
        message:
          'You chose not to require Brave New World (Mod properties, What players need), but every mod 5CAM makes uses parts of the game that only Brave New World has. For players without it, some or all of the mod may not load. Choose Automatic or Always require.',
      });
    }
  }
  const packages = DLC_PACKAGES.filter((pkg) => needs.has(pkg.id)).map((pkg) => ({ package: pkg, reasons: needs.get(pkg.id)! }));
  validateBlockedPackages(p, packages, issues);
  return { issues, needs: packages };
}

/** The standing reason a mod needs Brave New World (packageNeeds): the app writes its tables. No full stop: what shows a reason ends it. */
export const BNW_TABLES = 'Every mod 5CAM makes uses parts of the game that only Brave New World has';

/** Looks like a GUID (8-4-4-4-12 hex), with a pair of braces around it or none. */
const GUID = '[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}';
const GUID_RE = new RegExp(`^(?:${GUID}|\\{${GUID}\\})$`, 'i');
/** What to say of an id with a brace at one end only, or nothing. */
const loneBrace = (id: string) => (id.startsWith('{') !== id.endsWith('}') ? ' It has a { or a } at one end only: remove it, or add the other.' : '');

/** Whether a mod id is one the game can use. */
export const isModId = (id: string | undefined): boolean => !!id && GUID_RE.test(id.trim());
/** What to do about a missing or damaged mod id, which cannot be typed: the button beside it, and what a new id means. */
const MAKE_ID = 'Open Mod properties, Advanced, and press “Make a new mod id”. If you have shared or played the mod, look for an earlier copy of the project first: with a new id the game takes this for a different mod.';

/**
 * Validate the `.modinfo` compatibility relationships: a bad GUID, an impossible
 * version range, or a mod listed as both required and incompatible would
 * produce a manifest the game silently rejects or that contradicts itself.
 */
function validateModRelationships(project: ModProject, issues: ValidationIssue[]): void {
  const p = project.properties;
  const rels = p.modRelationships ?? [];
  // `row`: the rule a problem is about, so its "Go to" lands on that rule.
  const say = (severity: ValidationIssue['severity'], message: string, row?: number) =>
    issues.push({ severity, componentId: null, field: 'modRelationships', ...(row !== undefined ? { row } : {}), message });

  /** What a rule is about, by the name its user knows: any rule's title for the same mod, or the game's own download. */
  const nameOfTarget = (rule: ModRelationship): string => {
    const id = cleanGuid(rule.id ?? '');
    const title = (r: ModRelationship) => (r.title ?? '').trim();
    return title(rule) || (id ? rels.filter((r) => cleanGuid(r.id ?? '') === id).map(title).find(Boolean) || packageByGuid(id)?.name || '' : '');
  };
  const seen = new Map<string, number>();
  /** The rules that need each mod or download, with the place of the last. */
  const needed = new Map<string, { rules: ModRelationship[]; row: number }>();
  const selfGuid = cleanGuid(p.guid ?? '');

  rels.forEach((r, i) => {
    const err = (message: string) => say('error', message, i);
    const warn = (message: string) => say('warning', message, i);
    const id = (r.id ?? '').trim();
    const targetNoun = r.target === 'dlc' ? 'download' : 'mod';
    const who = `Rule ${i + 1}${nameOfTarget(r) ? ` (${nameOfTarget(r)})` : ''}`;
    // The game file gives a mod's name, not a download's; its writer drops a character a text cannot hold.
    const problem = r.target === 'mod' && typeof r.title === 'string' ? characterProblem(`Rule ${i + 1}: mod name`, r.title.trim(), true) : undefined;
    if (problem) err(`Mod properties, “If this mod needs another mod”: ${problem}`);
    if (!id) {
      err(`${who} names no ${targetNoun}: fill in its id, or remove the rule.`);
      return;
    }
    if (!GUID_RE.test(id)) {
      err(`${who}: “${id}” is not ${withArticle(targetNoun)} id (groups of 8, 4, 4, 4 and 12 characters 0-9 and A-F, joined by hyphens).${loneBrace(id)} ${r.target === 'mod' ? 'Choose the mod again, or type its id.' : 'Type its id again.'}`);
    }
    if (selfGuid && cleanGuid(id) === selfGuid) {
      err(`${who} is about this mod itself, which ${r.relation === 'dependency' ? 'cannot need itself' : r.relation === 'block' ? 'nobody could then turn on' : 'cannot load after itself'}. Remove the rule.`);
    }
    const whole = (n: number | undefined) => n == null || (Number.isInteger(n) && n >= 0 && n <= HIGHEST_VERSION);
    if (!whole(r.minVersion)) {
      err(`${who}: its lowest version must be a whole number from 0 to ${HIGHEST_VERSION}.`);
    }
    if (!whole(r.maxVersion)) {
      err(`${who}: its highest version must be a whole number from 0 to ${HIGHEST_VERSION}.`);
    }
    if (whole(r.minVersion) && whole(r.maxVersion)) {
      const { min, max } = writtenRange(r);
      if (min > max) {
        err(
          r.maxVersion != null
            ? `${who}: its lowest version is above its highest, so no version fits. Change one of them.`
            : `${who}: its lowest version is ${min}, but an empty highest version means ${max}, so no version fits. Set its highest version to ${min} or more.`,
        );
      } else if (r.relation === 'dependency') {
        const same = needed.get(cleanGuid(id));
        needed.set(cleanGuid(id), { rules: [...(same?.rules ?? []), r], row: i });
      }
    }
    if (r.target === 'mod' && !(r.title ?? '').trim()) {
      warn(`${who} has no mod name, so players would see a blank name on the game’s Mods screen. Type that mod’s name.`);
    }
    const key = `${r.relation}:${cleanGuid(id)}`;
    const first = seen.get(key);
    if (first !== undefined) warn(`${who} says the same as rule ${first + 1}, so the mod is listed more than once. Remove one of them.`);
    else seen.set(key, i);
  });

  // A mod read for its settings (./otherMods.ts).
  for (const message of otherModRuleWarnings(project)) say('warning', message);

  for (const [id, { rules, row }] of needed) {
    const name = nameOfTarget(rules[0]!) || id;
    const { min, max } = sharedRange(rules);
    if (min > max) {
      const ranges = rules.map(writtenRange).map((r) => `${r.min} to ${r.max}`);
      say('error', `${name} is needed by rules that ask for different versions (${ranges.join('; ')}), and no version fits them all. Keep one rule for it, or give them versions that overlap.`, row);
    }
  }
  const seenBoth = new Set<string>();
  rels.forEach((r, i) => {
    const id = cleanGuid(r.id ?? '');
    if (r.relation !== 'block' || !id || seenBoth.has(id)) return;
    const needs = rels.findIndex((x) => x.relation === 'dependency' && cleanGuid(x.id ?? '') === id);
    if (needs < 0) return;
    seenBoth.add(id);
    say('error', `${nameOfTarget(r) || `Rule ${i + 1}`} is both needed (rule ${needs + 1}) and refused (rule ${i + 1}), so nobody could turn this mod on. Remove one of the two rules.`, i);
  });
}

/**
 * A rule refusing an expansion or pack the mod requires, whether chosen, needed by something in it or always (Brave New
 * World): checked once every requirement is known. One a rule requires is said by {@link validateModRelationships}.
 */
function validateBlockedPackages(p: ModProperties, needs: readonly PackageNeed[], issues: ValidationIssue[]): void {
  const byRule = handRequired(p);
  const required = requiredPackages(p, needs).filter((pkg) => !byRule.has(pkg.id));
  (p.modRelationships ?? []).forEach((r, row) => {
    const pkg = r.relation === 'block' ? required.find((x) => x === packageByGuid(r.id ?? '')) : undefined;
    if (!pkg) return;
    issues.push({
      severity: 'error',
      componentId: null,
      field: 'modRelationships',
      row,
      message: `Rule ${row + 1} says this mod cannot be used with ${pkg.name}, but the mod requires it (Mod properties, What players need), so nobody could turn it on. Remove the rule${pkg.id === 'braveNewWorld' ? '' : `, or stop requiring ${pkg.name}`}.`,
    });
  });
}

export function hasErrors(issues: ValidationIssue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}

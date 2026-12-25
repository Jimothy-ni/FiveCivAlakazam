/**
 * Great Work validation (docs/reference/game-code/religions-great-works-routes.md, Parts 2 and 3).
 *
 * Its boxes are columns of its fresh row, checked as every column is (a kind, dig site or era the game has). Then what
 * the game's code needs: a kind 5CAM can make (never a class the game does not have), an
 * artifact's dig site and era, nothing set that its kind never reads, words for a writing, and a way into a game
 * (a name carries it, a building gives it, or archaeologists find it).
 */

import type { GreatWorkComponent } from '../types';
import { isNew, textOf } from '../types';
import { componentChecks, viewsOf, type V } from './shared';
import { andList, quotedName, possessive } from '../format';
import { componentTypeName } from '../ids';
import { columnLabel } from '../schema/tableFields';
import { ARTIFACT, DIG_SITE_KINDS, GAME_ARTIFACT_ERAS, carriedKind, paintingSize, KIND_ONLY_COLUMNS, OFFERED_GREAT_WORK_KINDS, WRITING, greatWorkKind, isOn } from '../schema/greatWorks';
import { pictureTooSmall } from '../art/pictures';
import { lateEraWords, workMakers } from '../greatWorkReach';
import { ERAS } from '../schema/civ5data';
import { assetDrawn } from '../schema/areas';
import { fieldLabel } from '../schema/fieldLabels';
import { DB_TYPE_PACKAGES } from '../schema/civ5db.generated';

/** A box's words by its key (fieldLabels.ts). */
const L = (key: string) => fieldLabel('greatWork', key) ?? { label: key };

const isSet = (v: unknown) => v !== undefined && v !== null && v !== '';

export function validateGreatWork(v: V, c: GreatWorkComponent): void {
  const { err, warn, checkColumns, checkAsset, todo } = componentChecks(v, c);
  // The GreatWorks table ships with Brave New World only: a reason in packageNeeds as any base is (validate/index.ts),
  // its label read from the game's files (DB_TYPE_PACKAGES of the writing class: every class is Brave New World's), and
  // recorded with no kind chosen too. On its kind box ("What kind"); the kind's own column records no second reason
  // (shared.ts checkColumns).
  v.checkPackage(c.id, c.name, 'a Great Work', DB_TYPE_PACKAGES[WRITING] ?? null, 'GreatWorkClassType');
  checkColumns(c.columns, 'GreatWorks', true);
  const W = (column: string) => columnLabel('GreatWorks', column);
  const kindType = c.columns.GreatWorkClassType;
  const kind = greatWorkKind(kindType);
  if (!isSet(kindType)) {
    err(`choose what kind of Great Work it is (${OFFERED_GREAT_WORK_KINDS.map((k) => k.label.toLowerCase()).join(', ')}): with none it fits no slot, so nothing in a game could ever hold it.`, 'GreatWorkClassType');
    return;
  }
  // Any other value is not one of the game's classes: the column check above says so.
  if (!kind) return;

  const artifact = kindType === ARTIFACT;
  const writing = kindType === WRITING;
  // A setting its kind never reads (the one list: GREAT_WORK_KINDS `reads`): the game ignores it, or reads it wrongly.
  const WHY_UNREAD: Readonly<Record<string, string>> = {
    ArtifactClassType: `only an artifact is dug up at a kind of dig site; ${kind.one} never is, so the game ignores it.`,
    EraType: `only an artifact’s era is read; ${kind.one} takes the era of the player who makes it.`,
  };
  for (const column of KIND_ONLY_COLUMNS.filter((col) => !kind.reads.includes(col) && isSet(c.columns[col]))) {
    if (column === 'ArchaeologyOnly') {
      // The game reads it on any kind (CvGame.cpp 11418) and treats every such find as a writing.
      if (isOn(c.columns[column])) err(`“${W(column)}” is on, but only a writing can be found that way: the archaeology screen and the city treat every such find as a writing, so ${kind.one} would be placed wrongly. Turn it off.`, column);
    } else warn(`“${W(column)}” is set, but ${WHY_UNREAD[column] ?? `${kind.one} never reads it.`} Remove it.`, column);
  }

  if (artifact) {
    const dig = c.columns.ArtifactClassType;
    if (!isSet(dig)) err(`choose where archaeologists dig it up (“${W('ArtifactClassType')}”): with none the game never finds it.`, 'ArtifactClassType');
    else if (!DIG_SITE_KINDS.some((d) => d.type === dig)) err(`“${W('ArtifactClassType')}” must be one of the kinds of dig site that hold artifacts (${DIG_SITE_KINDS.map((d) => d.label.toLowerCase()).join(', ')}): the game never looks for an artifact of any other.`, 'ArtifactClassType');
    // No era is the game's own general finds' choice (GetArtifact, CvCultureClasses.cpp 4989-5055); an era after the
    // technologies that reveal dig sites has sites only in some games (lateEraWords).
    const era = c.columns.EraType;
    const late = lateEraWords(era, viewsOf(v));
    if (late) warn(`“${W('EraType')}” is the ${ERAS.find((e) => e.type === era)!.label} era: ${late}. Choose the era of its dig sites, or no era, unless the mod is for such games.`, 'EraType');
    // A no-era artifact is one of the general finds only for an era with no artifact of its kind: an artifact of this
    // mod for the Industrial or a later era (the game has none) takes that era over from it.
    if (!isSet(era) && isSet(dig)) {
      const over = (v.project?.components ?? []).filter(
        (o) => o.id !== c.id && isNew(o, 'greatWork') && o.columns.GreatWorkClassType === ARTIFACT && o.columns.ArtifactClassType === dig && typeof o.columns.EraType === 'string' && !GAME_ARTIFACT_ERAS.includes(o.columns.EraType)
      );
      if (over.length > 0) {
        const eras = [...new Set(over.map((o) => ERAS.find((e) => e.type === o.columns.EraType)?.label ?? String(o.columns.EraType)))];
        warn(
          `it has no era, so archaeologists find it only at dig sites of an era that has no artifact of its own. ${andList(over.map((o) => quotedName(o.name)))} of this mod ${over.length === 1 ? 'is' : 'are'} made for the ${andList(eras)} era, so this one is not found there, and most games have no other such dig sites. Choose an era for it too, or clear the era of ${over.length === 1 ? 'the other one' : 'the others'}.`,
          'EraType'
        );
      }
    }
  }

  // The popup shows the picture the work names (GreatWorkPopup.lua 89-101). A painting has no other: with none, the game
  // would load a picture named "". A writing or music without one shows the game's background for its kind.
  const drawn = assetDrawn(c, 'image');
  if (drawn && !kind.image && !c.assets.image) err(`choose its picture under “${L('assets.image').label}”: a painting shows it when it is opened, and has no other.`, 'assets.image');
  if (!drawn && c.assets.image) warn(`it holds a picture, but ${kind.one} opens no page to show it on, so the picture is not written. Remove it.`, 'assets.image');
  checkAsset(c.assets.image, 'Great Work picture', 'assets.image');
  // Most of the game's paintings are 576 high (PAINTING_SIZE): a smaller picture is enlarged and looks soft.
  const picture = drawn && c.assets.image ? v.project?.assets.find((a) => a.id === c.assets.image) : undefined;
  if (picture && pictureTooSmall(picture.width, picture.height, 'painting', 'fit')) {
    warn(`its picture is ${picture.width} by ${picture.height}, smaller than the ${paintingSize(picture.width, picture.height).width} by ${paintingSize(picture.width, picture.height).height} it is made at, as most of the game’s own paintings are 576 high, so it is enlarged and will look soft. Import a larger picture if you have one.`, 'assets.image');
  }
  if (!kind.showsWords && textOf(c, 'Quote').trim()) {
    warn('an artifact opens no page when clicked in a city, so its words are never shown. Remove them.', 'texts.Quote');
  }
  if (writing && !textOf(c, 'Quote').trim()) {
    todo(`it has no words, so a player who opens it sees only its title. Write a short passage under “${L('texts.Quote').label}”.`, 'texts.Quote');
  }

  // A way into a game.
  const type = componentTypeName('greatWork', c, v.prefix);
  const makers = workMakers(v.project, type, viewsOf(v));
  // A name carrying a kind no Great Person of the game makes (it was switched to an artifact after): the game lets it.
  if (!carriedKind(kindType) && makers.names.length > 0) {
    warn(
      `${makers.names.map((n) => `${quotedName(n.name)} on ${n.item}`).join(', ')} still ${makers.names.length === 1 ? 'carries' : 'carry'} it, but it is ${kind.one}, which no Great Person of the game makes. The game allows it, but may show nothing for it on the Great Person’s page. Not tried in a game yet. Remove the name, or choose another kind.`,
      'carriedBy'
    );
  }
  const found = artifact || (writing && isOn(c.columns.ArchaeologyOnly));
  if (!found && makers.names.length === 0 && makers.buildings.length === 0) {
    const who = kind.carrier?.words ?? 'Great Person';
    todo(
      `nothing in this mod makes it: no ${possessive(who)} name carries it and no building gives it, so it never appears in a game. Give it to a name under “${L('carriedBy').label}”${writing ? ', or set it to be found only by archaeologists' : ''}.`,
      'carriedBy'
    );
  }
  if (writing && isOn(c.columns.ArchaeologyOnly) && makers.names.length > 0) {
    warn(
      `it is found only by archaeologists, and ${makers.names.length === 1 ? 'a name carries' : 'names carry'} it too (${makers.names.map((n) => `${quotedName(n.name)} on ${n.item}`).join(', ')}), so it could exist twice in one game: the game never stops a Great Work being made twice. Choose one way.`,
      'carriedBy'
    );
  }
}

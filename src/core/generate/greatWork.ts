/**
 * Great Work generator.
 *
 * A new Great Work is a fresh GreatWorks row, written as XML GameData (it is based on no game row, as a new
 * technology is not): its name and words as text keys, its kind (GreatWorkClassType), an artifact's dig site and era,
 * a writing's "found only by archaeologists" (ArchaeologyOnly), and the shared background picture of its kind
 * (Image). A recording overrides the kind's default sound (Audio).
 * What carries it into a game is written by other items: a name on a Great Person (their
 * Unit_UniqueNames rows), or a building's "Free Great Work when built". Every claim:
 * docs/reference/game-code/religions-great-works-routes.md, Parts 2 and 3.
 */

import { addAudio } from './audio';
import type { GreatWorkComponent } from '../types';
import { textOf } from '../types';
import { componentTypeName, ownFileName, toFileFragment, txtKey } from '../ids';
import type { GameDataTable } from '../emit/xml';
import { FIVE_CAM_STAMP, markWorded, pictureJob, pushExplain, viewsOfCtx, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { renderGameDataXml } from '../emit/xml';
import { columnLabel } from '../schema/tableFields';
import { ARTIFACT, DIG_SITE_KINDS, MUSIC, PAINTING, WRITING, greatWorkKind, greatWorkYieldWords, isOn, paintingSize } from '../schema/greatWorks';
import { greatWorkWhereWords, workMakers } from '../greatWorkReach';
import { ERAS } from '../schema/civ5data';
import { assetDrawn } from '../schema/areas';


export function generateGreatWork(ctx: Ctx, w: GreatWorkComponent): GeneratedTextFile[] {
  const type = componentTypeName('greatWork', w, ctx.prefix);
  const file = toFileFragment(w);
  const t = ctx.text;
  const kindType = typeof w.columns.GreatWorkClassType === 'string' ? w.columns.GreatWorkClassType : '';
  const kind = greatWorkKind(kindType);
  const artifact = kindType === ARTIFACT;
  const writing = kindType === WRITING;
  const words = textOf(w, 'Quote');
  /** Whether its kind reads a column only some kinds read (GREAT_WORK_KINDS `reads`, the one list). */
  const reads = (column: string) => !!kind?.reads.includes(column);

  // Its own picture: a file of its own (GreatWork_<name>.dds, never a game file's name), at the game's
  // paintings' size and shape (PAINTING_SIZE), written by the export from the imported PNG.
  const drawn = assetDrawn(w, 'image');
  const asset = drawn && w.assets.image ? ctx.project.assets.find((a) => a.id === w.assets.image) : undefined;
  const picture = asset ? `${ownFileName(ctx.project.properties.guid, `GreatWork_${file}`)}.dds` : undefined;
  // Through the one picture path (art/pictures.ts kind `painting`): no fit choice, its own shape kept.
  if (asset && picture) ctx.imageJobs.push(pictureJob('painting', asset.id, picture, 'fit', asset));

  const row: Record<string, string | number | boolean | null> = {
    Type: type,
    Description: t.add(txtKey(type), w.name),
    GreatWorkClassType: kindType || null,
    // An artifact's dig site and era, read on an artifact only (CvCultureClasses.cpp 5007-5017): written where its kind reads them.
    ArtifactClassType: reads('ArtifactClassType') && typeof w.columns.ArtifactClassType === 'string' ? w.columns.ArtifactClassType : null,
    EraType: reads('EraType') && typeof w.columns.EraType === 'string' ? w.columns.EraType : null,
    // Its own picture, else the one background every work of its kind shows (GreatWorkPopup.lua 89-101); an
    // artifact opens no popup.
    Image: picture ?? kind?.image ?? null,
    Audio: addAudio(ctx, w, 'workAudio', type) ?? kind?.audio ?? null,
    // Its words, shown under its title when it is opened (GreatWorkPopup.lua 162-167); with none the game's "" stays.
    // An artifact opens no popup (CityView.lua 392), so its words are never shown: written as typed, and validation says so.
    Quote: words.trim() ? t.add(txtKey(type, 'QUOTE'), words) : null,
    // A writing hidden at a dig site (CvGame.cpp 11413-11428); the game reads it on any kind, so 5CAM writes it on a writing only.
    ArchaeologyOnly: reads('ArchaeologyOnly') && isOn(w.columns.ArchaeologyOnly) ? true : null,
  };

  const views = viewsOfCtx(ctx);
  const makers = workMakers(ctx.project, type, views);
  const where = greatWorkWhereWords(w, makers, views);
  const era = typeof w.columns.EraType === 'string' ? (ERAS.find((e) => e.type === w.columns.EraType)?.label ?? w.columns.EraType) : undefined;
  const dig = DIG_SITE_KINDS.find((d) => d.type === w.columns.ArtifactClassType)?.label;
  // Its kind, and an artifact's dig site and era, and a writing's "found only by archaeologists", are said by the lines
  // below, each led by its box's words; a box its kind never reads is worded with every other box it sets.
  markWorded(ctx, 'GreatWorks', ['GreatWorkClassType', ...(artifact ? ['ArtifactClassType', 'EraType'] : []), ...(writing && isOn(w.columns.ArchaeologyOnly) ? ['ArchaeologyOnly'] : [])]);
  const W = (column: string) => columnLabel('GreatWorks', column);
  pushExplain(ctx, {
    title: `Great Work: ${w.name}`,
    details: [
      `${W('GreatWorkClassType')}: ${kind ? kind.label.toLowerCase() : 'none chosen'}. ${greatWorkYieldWords(ctx.project)}`,
      ...(artifact ? [`${W('ArtifactClassType')}: ${(dig ?? 'no kind of dig site chosen').toLowerCase()}; ${W('EraType').toLowerCase()}: ${era ?? 'none, so it can be found from any era the game has no such find for (the Industrial era and later)'}.`] : []),
      // Its words are said with every item's words ("Its words: …"), by the orchestrator.
      ...(writing && !words.trim() ? ['No words: players who open it see only its title.'] : []),
      ...(asset || kindType === PAINTING ? [asset ? `Its picture, made ${paintingSize(asset.width, asset.height).width} by ${paintingSize(asset.width, asset.height).height} as the game’s own paintings are, is shown when it is opened.` : 'No picture yet: it cannot be written until one is imported.'] : []),
      ...(writing && isOn(w.columns.ArchaeologyOnly) ? [`${W('ArchaeologyOnly')}: yes. It is hidden at a dig site, at most once in a game, and only a few such writings are found in a game.`] : []),
      ...where,
      ...(!w.assets.workAudio && (kindType === MUSIC || (writing && !isOn(w.columns.ArchaeologyOnly)))
        ? [`Silent when opened: the game plays a recording for each of its own ${kindType === MUSIC ? 'pieces' : 'books'}, and yours has none.`]
        : []),
    ],
    technical: [`Name in the game: ${type}.`, `File: XML/GreatWork_${file}.xml${picture ? `; Art/${picture}` : ''}.`, writesToWords(['GreatWorks'])],
  });

  const tables: GameDataTable[] = [{ name: 'GreatWorks', rows: [row] }];
  return [{ path: `XML/GreatWork_${file}.xml`, updateDatabase: true, content: renderGameDataXml(tables, `${FIVE_CAM_STAMP}\nGreat Work: ${w.name}`) }];
}

/**
 * Mod export (Node-only): renders the full mod folder contents — text files
 * from generateMod, DDS art from imported PNGs, and a .modinfo with real MD5
 * checksums, exactly as ModBuddy would have produced.
 */

import { planPack, scriptProblem } from './packPlan';
import { checkSource } from './packFiles';
import { plural, quotedName } from './format';
import { decodePng } from './art/pngFile';
import { generateMod } from './generate';
import { largestDrawnSizes } from './generate/shared';
import { renderModinfo, type ModinfoFileEntry } from './modinfo';
import { failureWords, withSystemWords } from './failureWords';
import { assetWords, modFolderName, modinfoFileName as modinfoFileNameOf } from './exportNames';
import type { RgbaImage } from './vendor/modules/image';
import { checkWav } from './art/wav';
import { encodeArt } from './art/artFormat';
import { hasOwnGround, promotionIcon } from './art/promotionIcon';
import { exportPicture, fitWords, PICTURES, shrinkKeepingShape, toShape, type PictureFit, type PictureKind } from './art/pictures';
import { standInIcons } from './art/standIn';
import { assessSymbolSource, deriveWhiteSymbol, iconSet } from './vendor/domains/civ5/alpha-icon';
import { freezeDatabaseIds } from './migrate';
import { hasErrors, validateProject, validateProjectWithNeeds } from './validate';
import { requiredPackages } from './schema/packages';
import { buildAuditManifest, type BuildManifest } from './manifest';
import { md5Hex, sealAudit } from './auditFile';
import { GAME_TESTS_FILE, gameTestsFor, renderGameTestChecklist } from './gameTests';
export { GAME_TESTS_FILE } from './gameTests';
import type { BuiltFile, ModProject, ValidationIssue } from './types';
import { assetIdsOf } from './types';
import type { ExplainEntry } from './generate';

/** Debug manifest written into the mod folder; excluded from the .modinfo file list. */
export const BUILD_AUDIT_FILE = 'FiveCivAlakazam.audit.json';

/**
 * The files of a build that go to other people, in the zip to share: all but the two written for the mod's maker, the
 * list of things to try and the record that lets the next export know its own folder. The game reads neither.
 */
export function filesToShare(files: readonly BuiltFile[]): BuiltFile[] {
  return files.filter((f) => f.path !== GAME_TESTS_FILE && f.path !== BUILD_AUDIT_FILE);
}

/** Build-time options resolved from the chosen export profile. */
interface BuildOptions {
  /** Convert and include icon/image art (DDS). Off = a no-art quick test. */
  includeArt?: boolean;
  /**
   * With art off: reads a file of the export already at the target, by the mod
   * folder name and a path inside it (e.g. "Art/CivFoo_256.dds"), or null when
   * there is none. Art a full export left there is carried into this one (and
   * listed in the .modinfo), so a quick no-art test does not delete it.
   */
  readExistingArt?: (folderName: string, relativePath: string) => Uint8Array | null;
}

/**
 * Thrown when an export is attempted on a project that has validation errors.
 * Carries the issues so the caller can surface them instead of writing a mod
 * the game would reject or silently mishandle.
 */
export class ExportValidationError extends Error {
  constructor(public readonly issues: ValidationIssue[]) {
    const errors = issues.filter((i) => i.severity === 'error');
    super(
      `This project has ${plural(errors.length, 'error', 'errors')} and cannot be exported:\n` +
        errors.map((i) => `  • ${i.message}`).join('\n')
    );
    this.name = 'ExportValidationError';
  }
}

export interface BuildResult {
  /** All files of the mod, paths relative to the mod folder. */
  files: BuiltFile[];
  /** Folder name the mod should be written into, e.g. "My Mod (v 1)". */
  folderName: string;
  modinfoFileName: string;
  warnings: ValidationIssue[];
  explain: ExplainEntry[];
  /** The record of the build, for programs to read (also written into the mod folder as JSON). */
  manifest: BuildManifest;
}

type AssetReader = (assetId: string) => Buffer;

/** Shrink a source much larger than anything drawn from it, once, keeping its shape: art/pictures.ts. */
const shrinkOnce = shrinkKeepingShape;

/**
 * A picture as an icon of each size. One that is not square is centred on a transparent square first, never stretched:
 * here, because `iconSet` pads only up to 4096 pixels a side and a picture may have twice that (MAX_IMAGE_SIDE).
 */
const iconsOf = (picture: RgbaImage, sizes: readonly number[]): Map<number, RgbaImage> => iconSet(toShape(picture, 1, 1, 'fit', true), sizes);


export function buildMod(project: ModProject, readAsset: AssetReader, options: BuildOptions = {}): BuildResult {
  const { includeArt = true, readExistingArt } = options;
  // Freeze database identities first, so the exported `Type` strings are the
  // stable, persisted ones, then re-run validation at the build/export boundary
  // itself: UI-level gating is not enough — the renderer (or a script) can call
  // export directly, and invalid output is exactly what must never reach disk.
  // Validated before freezing too: a first export a problem stops must not say a name "was
  // fixed when the mod was first exported" when no export happened. Freezing only fixes the names the items have now.
  const unfrozen = validateProject(project);
  if (hasErrors(unfrozen)) {
    throw new ExportValidationError(unfrozen);
  }
  const frozen = freezeDatabaseIds(project);
  // The same pass says which expansions and packs the mod needs, for the .modinfo.
  const { issues, needs } = validateProjectWithNeeds(frozen);
  if (hasErrors(issues)) {
    throw new ExportValidationError(issues);
  }
  project = frozen;
  const generated = generateMod(project);
  // An item whose writing stopped is left out, which is no mod to export.
  if (hasErrors(generated.warnings)) throw new ExportValidationError(generated.warnings);
  const folderName = modFolderName(project.properties);
  const files: BuiltFile[] = [];

  for (const f of generated.files) {
    files.push({ path: f.path, content: f.content, importIntoVFS: f.importIntoVFS ?? false, updateDatabase: f.updateDatabase });
  }

  // The largest size each image is drawn at, for shrinkOnce (the editor's preview asks the same, generate/shared.ts).
  const largest = largestDrawnSizes(generated);

  const decoded = new Map<string, RgbaImage>();
  // Each image's size as read, before it is shrunk (for the picture warnings).
  const readSize = new Map<string, { width: number; height: number }>();
  const getAsset = (assetId: string): RgbaImage => {
    let img = decoded.get(assetId);
    if (!img) {
      // Outside the try: a file that cannot be read says itself which it is, and what uses it.
      const bytes = readAsset(assetId);
      try {
        const full = decodePng(bytes);
        readSize.set(assetId, { width: full.width, height: full.height });
        img = shrinkOnce(full, largest.get(assetId));
      } catch (err) {
        const { said, technical } = failureWords(err);
        const message = `The picture “${assetName(assetId)}” could not be used. ${said ?? 'Import another copy of it.'}${assetWords(project, assetId).usedBy}`;
        throw new Error(technical === null ? message : withSystemWords(message, technical), { cause: err });
      }
      decoded.set(assetId, img);
    }
    return img;
  };

  // Problems found while converting art (a white symbol that loses colour detail,
  // say), reported with the build's other warnings rather than dropped.
  const artWarnings: ValidationIssue[] = [];

  // The component that uses an imported image, so an art warning points at it.
  const componentOfAsset = (assetId: string): string | null =>
    project.components.find((c) => assetIdsOf(c).includes(assetId))?.id ?? null;
  const assetName = (assetId: string): string => assetWords(project, assetId).name;
  // What an icon job draws, in the modder's terms (not its internal file base):
  // `the map flag of "Hoplite"`, `the leader portrait of "Atlantis"`.
  const artLabel = (job: { atlas: string; fileBase: string; componentId?: string }): string => {
    const owner = project.components.find((c) => c.id === job.componentId);
    const role = job.atlas.endsWith('__FLAG')
      ? 'map flag'
      : job.atlas.endsWith('__ALPHA')
        ? 'white civilization symbol'
        : job.atlas.startsWith('ATLAS_LEADER_')
          ? 'leader portrait'
          : 'icon';
    return owner ? `the ${role} of ${quotedName(owner.name)}` : `the ${role} ${job.fileBase}`;
  };
  // A civilization's symbol is white by its name already.
  const whiteLabel = (job: Parameters<typeof artLabel>[0]): string =>
    job.atlas.endsWith('__ALPHA') ? artLabel(job).replace(/^the/, 'The') : `The white symbol for ${artLabel(job)}`;

  if (includeArt) for (const job of generated.iconJobs) {
    let source: RgbaImage | null = null;
    const assetId = job.source.kind === 'placeholder' ? null : job.source.assetId;
    if (assetId) artWarnings.push(...iconSourceWarnings(getAsset(assetId), job.sizes, assetName(assetId), artLabel(job), job.componentId ?? componentOfAsset(assetId), !job.sizeChecked).map((w) => (job.field ? { ...w, field: job.field } : w)));
    if (job.source.kind === 'asset') {
      source = getAsset(job.source.assetId);
    } else if (job.source.kind === 'deriveWhite') {
      // Alpha mode for cut-out art; contrast mode for art on an opaque
      // background, which alpha mode would turn into a solid white square.
      // The module says what came of it by code; the words are 5CAM's, for the outcomes a modder can act on. That a
      // cut-out's colours are gone is not one: most icons have colours, and a symbol is white.
      const art = getAsset(job.source.assetId);
      const mode = assessSymbolSource(art).recommended;
      const symbol = deriveWhiteSymbol(art, { mode });
      const came = new Set(symbol.warnings.map((w) => w.code));
      source = symbol.image;
      if (!source.data.some((v, i) => i % 4 === 3 && v > 0)) {
        artWarnings.push({
          severity: 'warning',
          componentId: job.componentId ?? componentOfAsset(job.source.assetId),
          ...(job.field ? { field: job.field } : {}),
          message: `${whiteLabel(job)} came out empty: its image has no shape to trace. Use art with a transparent background, or a symbol in a colour that stands out from its background.`,
        });
      } else if (came.has('nothing-visible')) {
        artWarnings.push({
          severity: 'warning',
          componentId: job.componentId ?? componentOfAsset(job.source.assetId),
          ...(job.field ? { field: job.field } : {}),
          message: `${whiteLabel(job)} can hardly be seen: ${mode === 'contrast' ? 'the shape in its image is too close in colour to the background' : 'its image is nearly see-through'}. Use ${mode === 'contrast' ? 'art with a transparent background, or a shape in a colour that stands out from its background' : 'art that is solid where the symbol should be'}.`,
        });
      } else if (mode === 'contrast') {
        artWarnings.push({
          severity: 'warning',
          componentId: job.componentId ?? componentOfAsset(job.source.assetId),
          ...(job.field ? { field: job.field } : {}),
          message: `${whiteLabel(job)} was traced from colour contrast, because its image has no transparent background.${came.has('colour-detail-lost') ? ' Every colour of the shape became white, so a hole or detail in a second colour is filled in.' : ''} Check that it looks right; art with a transparent background gives a cleaner symbol.`,
        });
      }
    }
    // A promotion's shape gets the game's disc, plate or nothing behind it, by size.
    const shape = job.promotion && source && !hasOwnGround(source) ? source : null;
    const set = source ? iconsOf(source, job.sizes) : standInIcons(job.sizes, job.source.kind === 'placeholder' && !!job.source.white);
    for (const size of job.sizes) {
      const one = shape ? promotionIcon(shape, size) : set.get(size)!;
      // A grid with the icon in every cell (IconJob.fill: a game civilization's symbol at whatever index it has).
      const image = job.fill ? filledGrid(one, job.fill.perRow, job.fill.perColumn) : one;
      files.push({
        path: `Art/${job.fileBase}_${size}.dds`,
        // Icons stay uncompressed, as every icon atlas of the game's own is (art/artFormat.ts).
        content: encodeArt(image, 'icon', project.properties.pictureFiles),
        importIntoVFS: true,
        updateDatabase: false,
      });
    }
  }

  if (includeArt) for (const job of generated.imageJobs) {
    const src = getAsset(job.assetId);
    // Its size as read (the decoded copy may have been shrunk once, keeping its shape).
    const imported = readSize.get(job.assetId) ?? src;
    // A painting keeps its own shape (art/pictures.ts `ownShape`): nothing to fit, and its small-picture warning is
    // validation's (validateGreatWork), so the build adds none.
    if (!PICTURES[job.kind].ownShape) artWarnings.push(...imageSourceWarnings(imported, job.kind, job.fit, assetName(job.assetId), job.componentId ?? componentOfAsset(job.assetId)));
    // Made to its kind's shape as its fit says (black bars or cropped, never stretched), resized, and given the game's
    // frame for its kind (a map picture's rounded edge); a painting resized straight to its own size (the job's, from the
    // picture as imported): art/pictures.ts, the same call the editor's preview makes.
    const image = exportPicture(src, job.kind, job.fit, { width: job.width, height: job.height });
    files.push({
      path: `Art/${job.fileName}`,
      // DXT1/DXT5 like the game's own full pictures, or exact colours if the project asks (art/artFormat.ts).
      content: encodeArt(image, job.kind, project.properties.pictureFiles),
      importIntoVFS: true,
      updateDatabase: false,
    });
  }

  if (!includeArt) {
    // No art converted. Every art path the database points at is either carried
    // over from the export already at the target (a full export's Art/), so
    // this quick test does not delete it, or missing, and then said so.
    const expected = [
      ...generated.iconJobs.flatMap((job) => job.sizes.map((size) => `Art/${job.fileBase}_${size}.dds`)),
      ...generated.imageJobs.map((job) => `Art/${job.fileName}`),
    ];
    const kept: string[] = [];
    const missing: string[] = [];
    for (const path of expected) {
      const bytes = readExistingArt?.(folderName, path) ?? null;
      if (bytes) {
        kept.push(path);
        files.push({ path, content: bytes, importIntoVFS: true, updateDatabase: false });
      } else {
        missing.push(path);
      }
    }
    if (kept.length > 0) {
      artWarnings.push({
        severity: 'warning',
        componentId: null,
        message: `Art was not converted in this export: ${kept.length} art ${kept.length === 1 ? 'file was' : 'files were'} kept from the previous export, so any image changed since then is not updated. Export with art to refresh it.`,
      });
    }
    if (missing.length > 0) {
      artWarnings.push({
        severity: 'warning',
        componentId: null,
        message: `Art was not converted in this export, and ${missing.length} art ${missing.length === 1 ? 'file the mod points at does' : 'files the mod points at do'} not exist (for example ${missing[0]}): those icons show blank in the game. Export with art once to create them.`,
      });
    }
  }

  // Audio is already prepared when accepted. Even a quick build skips only picture conversion.
  for (const job of generated.audioJobs) {
    const content = readAsset(job.assetId);
    try {
      checkWav(content);
    } catch (error) {
      const owner = project.components.find((c) => c.id === job.componentId);
      const { said, technical } = failureWords(error);
      const message = `The recording under “${job.label}” of ${quotedName(owner?.name ?? '')} cannot go into the mod. ${said ?? 'Choose another recording there.'}`;
      throw new Error(technical === null ? message : withSystemWords(message, technical), { cause: error });
    }
    files.push({ path: job.path, content, importIntoVFS: true, updateDatabase: false });
  }

  const pack = generated.pack ?? planPack(frozen);
  for (const {file, path, vfs} of pack.jobs) {
    const bytes = readAsset(file.sourceAssetId);
    let content: Uint8Array = bytes;
    try {
      checkSource(file.name, bytes, { whole: false });
      if (file.purpose === 'scene' && !/<LeaderScene(?:\s|\/?>)/.test(new TextDecoder().decode(bytes))) throw Error('It is not a leader scene: the file has no LeaderScene part.');
      if (file.purpose === 'model' && !/<Model(?:\s|>)/i.test(new TextDecoder().decode(bytes))) throw Error('It is not a model file: the file has no Model part.');
      if (file.purpose === 'glyph') {
        if (bytes.length >= 24 && Math.max(bytes.readUInt32BE(16), bytes.readUInt32BE(20)) > 8192) throw Error('An icon can be at most 8192 pixels on each side.');
        content = encodeArt(iconsOf(decodePng(bytes), [22]).get(22)!, 'icon', 'exact');
      }
    } catch (error) {
      const { said, technical } = failureWords(error);
      const message = `“${file.name}” under Maps and media cannot go into the mod.${said ? ` ${said}` : ''} Remove it there, then add a good copy.`;
      throw new Error(technical === null ? message : withSystemWords(message, technical), { cause: error });
    }
    try {
      checkSource(file.name, bytes);
    } catch (error) {
      // Passed the check of the 5CAM that imported it, not today's: the mod holds it as before, and its maker is told.
      artWarnings.push({
        severity: 'warning', componentId: null, page: 'page:media', field: `file:${file.name}`,
        message: `${file.name} may not work in the game. ${error instanceof Error ? error.message : String(error)} Then remove the old copy in Maps and media and add it again. The mod was made with the file as it is.`,
      });
    }
    const script = scriptProblem(file, bytes);
    if (script) artWarnings.push({ severity: 'warning', componentId: null, page: 'page:media', field: `file:${file.name}`, message: script });
    files.push({path,content,updateDatabase:false,importIntoVFS:vfs});
  }
  const reload = new Set<string>();
  for (const {file} of pack.jobs) {
    if (file.purpose === 'model' || file.purpose === 'building') {
      reload.add('StrategicView');
      reload.add(frozen.components.find(c => c.id === file.target)?.area === 'unit' ? 'Unit' : 'Landmark');
    }
  }
  // Rows that add or change a unit's art definitions need the units read again: a unit whose definitions the game has not
  // read stops it when it is placed.
  const written = files.filter((f) => f.updateDatabase && typeof f.content === 'string').map((f) => f.content as string);
  if (written.some((sql) => /(?:INTO|UPDATE) ArtDefine_Unit/.test(sql))) reload.add('Unit');
  if (written.some((sql) => /(?:INTO|UPDATE) ArtDefine_StrategicView/.test(sql))) reload.add('StrategicView');
  // Rows that give the game's own sounds another name, with no recording imported, need the sounds read again too.
  if (generated.files.some((f) => f.updateDatabase && /INTO Audio_2DSounds/.test(f.content))) reload.add('audio');
  const entries: ModinfoFileEntry[] = files.map((f) => ({
    path: f.path,
    md5: md5Hex(f.content),
    importIntoVFS: f.importIntoVFS,
  }));

  const modinfoFileName = modinfoFileNameOf(project.properties);
  const modinfo = renderModinfo({
    properties: project.properties,
    files: entries,
    maps: pack.entries,
    gameplay: generated.files.filter(f => f.gameplay).map(f => f.path),
    reload: [...reload],
    updateDatabase: generated.files.filter((f) => f.updateDatabase).map((f) => f.path),
    packages: requiredPackages(project.properties, needs).map((pkg) => pkg.guid),
  });
  files.push({ path: modinfoFileName, content: modinfo, importIntoVFS: false, updateDatabase: false });

  // Report every non-error issue, not just generator warnings: validation also
  // raises warnings, and the live preview already shows both; art conversion
  // adds its own.
  const warnings = dedupeIssues([...issues.filter((i) => i.severity !== 'error'), ...generated.warnings, ...artWarnings]);

  // The game tests this mod's content needs, as a checklist to play: plain
  // text beside the .modinfo and kept out of its file list (the entries above are computed before this push), so the
  // game never reads it. Added before the audit manifest, which lists every file of the folder but itself.
  files.push({ path: GAME_TESTS_FILE, content: renderGameTestChecklist(frozen, gameTestsFor(frozen, needs, undefined, generated.writtenTexts ?? [])), importIntoVFS: false, updateDatabase: false });

  // Build audit manifest over every file the mod folder holds (database files
  // in load order, then art, then the .modinfo) and every warning, written into
  // the mod folder but kept out of the .modinfo file list (entries above are
  // computed before this push), so the game never reads it. Each file's md5 is in it, and its own, so the next export
  // sees a change to any of them (write.ts).
  const md5s = new Map(entries.map((e) => [e.path, e.md5]));
  const { manifest, text: audit } = sealAudit(
    buildAuditManifest(
      project,
      files.map((f) => ({ path: f.path, updateDatabase: f.updateDatabase, md5: md5s.get(f.path) ?? md5Hex(f.content) })),
      warnings,
      needs
    )
  );
  files.push({ path: BUILD_AUDIT_FILE, content: audit, importIntoVFS: false, updateDatabase: false });

  return {
    files,
    folderName,
    modinfoFileName,
    warnings,
    explain: generated.explain,
    manifest,
  };
}

/** Drop issues that are identical in severity, component, and message. */
function dedupeIssues(issues: ValidationIssue[]): ValidationIssue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = `${i.severity}\u0000${i.componentId ?? ''}\u0000${i.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** An icon repeated in every cell of a grid `perRow` across and `perColumn` down (IconJob.fill). */
export function filledGrid(icon: RgbaImage, perRow: number, perColumn: number): RgbaImage {
  const width = icon.width * perRow;
  const height = icon.height * perColumn;
  const data = new Uint8Array(width * height * 4);
  const rowBytes = icon.width * 4;
  for (let cy = 0; cy < perColumn; cy++) {
    for (let cx = 0; cx < perRow; cx++) {
      for (let y = 0; y < icon.height; y++) {
        const at = ((cy * icon.height + y) * width + cx * icon.width) * 4;
        data.set(icon.data.subarray(y * rowBytes, (y + 1) * rowBytes), at);
      }
    }
  }
  return { width, height, data };
}

/**
 * Warnings for an icon source: not square (it is padded, so it may look small
 * or off-centre in its circle), or smaller than the largest icon made from it
 * (it is enlarged, so it looks soft).
 */
function iconSourceWarnings(src: RgbaImage, sizes: number[], name: string, what: string, componentId: string | null, small = true): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const largest = Math.max(...sizes);
  if (src.width !== src.height) {
    out.push({
      severity: 'warning',
      componentId,
      message: `${name} is ${src.width}×${src.height}, not square: for ${what} it was centred on a transparent square rather than stretched. Crop it square for an icon that fills its frame.`,
    });
  }
  if (small && Math.max(src.width, src.height) < largest) {
    out.push({
      severity: 'warning',
      componentId,
      message: `${name} is ${src.width}×${src.height}, smaller than the ${largest}×${largest} icon made from it for ${what}, so it was enlarged and will look soft. Import an image at least ${largest} pixels across.`,
    });
  }
  return out;
}

/**
 * Warnings for a full picture (art/pictures.ts) of another shape (letterboxed or cropped, as its fit says). One too small is
 * validation's to say (validate/shared.ts `checkPicture`), once, at its picker.
 */
function imageSourceWarnings(size: { width: number; height: number }, kind: PictureKind, fit: PictureFit, name: string, componentId: string | null): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const spec = PICTURES[kind];
  const { width, height } = spec;
  const words = fitWords(size.width, size.height, kind, fit);
  if (words) {
    out.push({
      severity: 'warning',
      componentId,
      message:
        fit === 'fit'
          ? `${name} is ${size.width}×${size.height}, not the ${width}×${height} (${spec.shape}) shape of ${spec.what}: it was fitted inside with ${words}, never stretched. Choose “Fill” under the picture to crop it instead, or crop it to ${spec.shape} yourself.`
          : `${name} is ${size.width}×${size.height}, not the ${width}×${height} (${spec.shape}) shape of ${spec.what}: it was ${words}, as chosen under the picture.`,
    });
  }
  return out;
}


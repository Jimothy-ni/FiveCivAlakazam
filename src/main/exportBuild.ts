/**
 * The heavy part of an export: read the project's files, build the mod (text, converted art, .modinfo) and zip it.
 * Electron-free. The app runs it in a worker thread of its own (./exportWorker.ts), so a large project's
 * image conversion and zip never freeze the window; tests and a build without the worker file run it in place.
 *
 * Every file it reads is checked for size before it is read: recordings and packed files as before, and pictures
 * against the import limit (a PNG put in assets/ by hand could otherwise be any size), with their pixel size read
 * from the header before any is decoded.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_WAV_BYTES } from '../core/art/wav';
import { buildMod, filesToShare, type BuildResult } from '../core/build';
import { ASSET_GONE, assetWords } from '../core/exportNames';
import { getExportProfile } from '../core/exportProfiles';
import { failureWords, withSystemWords } from '../core/failureWords';
import { zipArchive } from '../core/vendor/modules/zip';
import { assetIdsOf, type ModProject } from '../core/types';
import { realAssetPath } from './projectFiles';
import { MAX_IMAGE_BYTES, MAX_IMAGE_SIDE, readPngSize } from './pngInfo';
import { callWorker } from './workerCall';

export interface ExportBuildInput {
  projectDir: string;
  /** The project with its identities frozen. */
  project: ModProject;
  profileId: string;
  /** The folder the mod folder goes in. */
  baseDir: string;
  /** Whether a quick export may carry over art from the export already at the target (only when it is this project's). */
  readExistingArt: boolean;
}

export interface ExportBuildOutput {
  result: BuildResult;
  zip: Uint8Array | null;
}

/**
 * Why a file of the project could not be read, when it is there: which it is, by the name it was imported under, and what
 * to do. A refusal that is already words for a person (a file outside the project's folder) is kept as it is.
 */
function unreadable(project: ModProject, assetId: string, err: unknown): Error {
  if (failureWords(err).said !== null) return err as Error;
  const { name, usedBy } = assetWords(project, assetId);
  return new Error(
    withSystemWords(`“${name}” in the project’s assets folder could not be read: another program may be using it, or your user account may not open it.${usedBy} Close programs that use the project folder (a sync or backup program), then export again.`, err),
    { cause: err }
  );
}

/** Read one asset of the project, refusing a file too large to handle before reading it. */
export function readExportAsset(projectDir: string, project: ModProject, assetId: string): Buffer {
  const asset = project.assets.find((a) => a.id === assetId);
  if (!asset) throw new Error(`A picture or recording this mod uses is not in the project any more, so nothing was exported.${assetWords(project, assetId).usedBy || ' It is under Maps and media.'} Remove it there, or import it again.`);
  let path: string;
  let info: ReturnType<typeof statSync>;
  try {
    path = realAssetPath(projectDir, asset.fileName);
    info = statSync(path);
  } catch (err) {
    if ((err as { code?: unknown } | null)?.code !== 'ENOENT') throw unreadable(project, assetId, err);
    const owner = project.components.find((c) => assetIdsOf(c).includes(assetId))?.name;
    const packed = project.pack?.files.find((f) => f.sourceAssetId === assetId)?.name;
    const where = owner ? ` It is used by “${owner}”: put the file back, or choose it there again.` : packed ? ` It is “${packed}” under Maps and media: put the file back, or remove it there and add it again.` : ' Put the file back.';
    throw new Error(`The file ${asset.fileName} ${ASSET_GONE}, so nothing was exported.${where}`, { cause: err });
  }
  const { name, usedBy } = assetWords(project, assetId);
  const read = (from: string): Buffer => {
    try {
      return readFileSync(from);
    } catch (err) {
      throw unreadable(project, assetId, err);
    }
  };
  if (!info.isFile()) throw new Error(`“${name}” cannot be used: ${asset.fileName} in the project’s assets folder is not an ordinary file.${usedBy} Import it there again.`);
  if (/\.(wav|pack)$/.test(asset.fileName)) {
    if (info.size > MAX_WAV_BYTES) throw new Error(`“${name}” is too large (${Math.round(info.size / 1024 / 1024)} MB). Use a file up to ${MAX_WAV_BYTES / 1024 / 1024} MB.${usedBy}`);
    return read(path);
  }
  if (info.size > MAX_IMAGE_BYTES) {
    throw new Error(`“${name}” is too large (${Math.round(info.size / 1024 / 1024)} MB). Use a picture under ${MAX_IMAGE_BYTES / 1024 / 1024} MB.${usedBy}`);
  }
  const bytes = read(path);
  const size = readPngSize(bytes);
  if (size && (size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE)) {
    throw new Error(`“${name}” is ${size.width}×${size.height} pixels. Pictures can be at most ${MAX_IMAGE_SIDE} pixels on a side.${usedBy}`);
  }
  return bytes;
}

/** Build (and zip, when the profile says so) in this thread. */
export async function buildForExport(input: ExportBuildInput): Promise<ExportBuildOutput> {
  const profile = getExportProfile(input.profileId);
  const result = buildMod(input.project, (assetId) => readExportAsset(input.projectDir, input.project, assetId), {
    includeArt: profile.includeArt,
    // A no-art export carries over the art a full export of this project left at the target.
    readExistingArt: (folderName, relativePath) => {
      if (!input.readExistingArt) return null;
      const path = join(input.baseDir, folderName, relativePath);
      return existsSync(path) ? readFileSync(path) : null;
    },
  });
  // Made before anything is written, so a name the zip refuses stops the export before the mod folder is replaced.
  // Civ V mods are unpacked on Windows, where two names differing only by letter case are one file: refuse rather
  // than ship a zip that loses one.
  const zip = profile.zip ? zipArchive(filesToShare(result.files), result.folderName, { refuseCaseVariants: true }) : null;
  return { result, zip };
}

/** The worker's built file, beside the main process's own (electron.vite.config.ts). */
export const EXPORT_WORKER_FILE = 'exportWorker.js';

/**
 * Build in a worker thread when its file is there (the built app), else in this thread (tests, a development run
 * without it).
 */
export function buildInWorker(dir: string): (input: ExportBuildInput) => Promise<ExportBuildOutput> {
  const file = join(dir, EXPORT_WORKER_FILE);
  return (input) => {
    if (!existsSync(file)) return buildForExport(input);
    return callWorker<ExportBuildOutput>(file, input, (code) => `The export stopped unexpectedly (code ${code}). Try again; if it keeps happening, restart 5CAM.`);
  };
}

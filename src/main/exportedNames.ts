/**
 * The names an export fixes (each item's Type in the game's database, freezeDatabaseIds) go into the project file before
 * the mod is written. Were they only in the window, a save that fails after the export, or a power cut, would leave a mod
 * whose Types the project does not know, and the next rename would give an exported item another. Electron-free.
 */

import { join } from 'node:path';
import { withFrozenIds } from '../core/adoptIds';
import { failureWords, withSystemWords } from '../core/failureWords';
import { loadProject } from '../core/migrate';
import { CURRENT_FORMAT_VERSION, type ModProject } from '../core/types';
import { serialized } from '../core/write';
import { sameFolder } from './folderNames';
import { PROJECT_FILE, readIfThere, stampOf, whyNotSaved, writeProjectFileAtomic } from './projectFiles';
import { jsonText } from './jsonText';
import type { Session } from './session';

/** One write of a project's file at a time: the window saves on its own while an export runs. */
export function inTurn<T>(projectDir: string, write: () => Promise<T>): Promise<T> {
  return serialized(join(projectDir, PROJECT_FILE), write);
}

/**
 * The project in the file's bytes when it is in the current format, as opening it gives it: a person or another version
 * may have left out what 5CAM fills in, or linked by a Type an item no longer has. Else null: missing, damaged or older.
 */
function currentProject(bytes: Uint8Array | null): ModProject | null {
  try {
    const project = bytes && (JSON.parse(jsonText(bytes)) as { formatVersion?: unknown } | null);
    return project?.formatVersion === CURRENT_FORMAT_VERSION ? loadProject(project) : null;
  } catch {
    return null;
  }
}

/**
 * Put the names of `frozen` (`project` as this export fixes them) into the project file. Only the names: the file may
 * hold edits newer than the export, or another program's version, which the window's next save then keeps aside as ever.
 * A file that is not there or in an older format is saved whole, as the window's first save would, the older one kept
 * beside it. Gives the name a
 * version another program had put there was kept under, if there was one.
 */
export async function keepExportedNames(session: Session, windowId: number, projectDir: string, project: ModProject, frozen: ModProject): Promise<{ keptAside?: string }> {
  return inTurn(projectDir, async () => {
    const open = session.folder(windowId);
    const isOpen = open !== undefined && sameFolder(open, projectDir);
    // From now on, whatever the window saves before it has taken the names itself gets them too.
    if (isOpen) session.setExportedNames(windowId, frozen);
    try {
      const bytes = await readIfThere(join(projectDir, PROJECT_FILE));
      const stamp = bytes && stampOf(bytes);
      const there = currentProject(bytes);
      // The mod holds the names of this export, whatever a save of a moment ago says.
      const next = there ? withFrozenIds(there, frozen, true) : frozen;
      if (next === (there ?? project)) return {};
      const asSeen = isOpen && stamp === session.stamp(windowId);
      const written = await writeProjectFileAtomic(projectDir, next, { expected: there || !isOpen ? stamp : session.stamp(windowId), ours: asSeen && session.wroteStamp(windowId) });
      if (isOpen && (asSeen || !there)) session.setStamp(windowId, written.stamp);
      return written.keptAside !== undefined ? { keptAside: written.keptAside } : {};
    } catch (err) {
      const words = (why: string) => `Nothing was exported, because your project could not be saved first: ${why}, then export again.`;
      const { code } = err as NodeJS.ErrnoException;
      const why = await whyNotSaved(projectDir, err);
      // With no cause a person can put right, the system's own words go with it.
      const message = why !== undefined ? words(why)
        : code !== undefined ? withSystemWords(words('the project file could not be written. Check that the disk it is on is connected'), err)
        : withSystemWords(`Nothing was exported, because your project could not be saved first. ${failureWords(err).said ?? 'Close the project and open it again, then export again.'}`, err);
      throw Object.assign(new Error(message, { cause: err }), code !== undefined ? { code } : {});
    }
  });
}

/**
 * What the main process itself knows is open, so IPC handlers never trust a
 * folder path the renderer sends. A project folder becomes "open" only when the
 * main process opened or created it (or the user picked it); handlers that take
 * a `projectDir` check it against this record. Electron-free, for unit tests.
 */

import { resolve } from 'node:path';
import type { ModProject } from '../core/types';
import { sameFolder } from './folderNames';

/** A project read for a window and not yet taken. */
interface Offer {
  dir: string;
  name: string;
  stamp: string | null;
}

export class Session {
  /** The open project folder per window (webContents id). */
  private readonly projects = new Map<number, string>();
  /** Folders the user may be shown in the file manager: mod folders written this session, and their zips. */
  private readonly written = new Set<string>();
  /** Asset files imported this session that a saved project may not reference yet. */
  readonly pendingAssets = new Set<string>();
  /**
   * Projects read for a window without being opened (the startup project, a
   * second launch's), waiting for the renderer to say it took them. Until it
   * does, the window's open project is unchanged: a renderer that ignored the
   * offer (the user opened another project meanwhile) keeps saving that one.
   */
  private readonly offers = new Map<number, Offer[]>();
  /**
   * The stamp of the project file as each window last read or wrote it (projectFiles.ts fileStamp; null when there
   * was none), so a save notices a file another program replaced meanwhile.
   */
  private readonly stamps = new Map<number, string | null>();
  /** Windows whose stamp is of a file they saved, not of one they read. */
  private readonly saved = new Set<number>();
  /** The project as each window last exported it, until the window saves it with the names that export fixed (exportedNames.ts). */
  private readonly exportedAs = new Map<number, ModProject>();

  /**
   * Record that `projectDir` was read for the window but not opened yet. Each read is its own offer: two launches
   * during startup do not replace one another, and the renderer may take either.
   */
  offer(windowId: number, projectDir: string, name: string, stamp: string | null = null): void {
    const list = (this.offers.get(windowId) ?? []).filter((o) => !sameFolder(o.dir, projectDir));
    this.offers.set(windowId, [...list, { dir: resolve(projectDir), name, stamp }]);
  }

  /** Whether the window has a project open, or one on its way that the renderer has not answered for yet. */
  isTaken(windowId: number): boolean {
    return this.projects.has(windowId) || !!this.offers.get(windowId)?.length;
  }

  /** The folder of the project the window has open, or was offered and may be opening. */
  folder(windowId: number): string | undefined {
    return this.projects.get(windowId) ?? this.offers.get(windowId)?.at(-1)?.dir;
  }

  /**
   * The renderer took the offered project: open it for the window. Returns the
   * offer (for the recent list), or null when `projectDir` is not what was offered.
   */
  takeOffer(windowId: number, projectDir: unknown): Offer | null {
    const offer = typeof projectDir === 'string' ? this.offers.get(windowId)?.find((o) => sameFolder(projectDir, o.dir)) : undefined;
    if (!offer) return null;
    this.offers.delete(windowId);
    this.open(windowId, offer.dir, offer.stamp);
    return offer;
  }

  /** `saved`: the window wrote the file with this stamp itself (a new project), rather than reading it. */
  open(windowId: number, projectDir: string, stamp: string | null = null, saved = false): void {
    this.projects.set(windowId, resolve(projectDir));
    this.stamps.set(windowId, stamp);
    this.exportedAs.delete(windowId);
    if (saved) this.saved.add(windowId);
    else this.saved.delete(windowId);
    this.pendingAssets.clear();
  }

  close(windowId: number): void {
    this.projects.delete(windowId);
    this.offers.delete(windowId);
    this.stamps.delete(windowId);
    this.saved.delete(windowId);
    this.exportedAs.delete(windowId);
    this.pendingAssets.clear();
  }

  /** What the window's last export fixed names in, or undefined when the window has saved them since. */
  exportedNames(windowId: number): ModProject | undefined {
    return this.exportedAs.get(windowId);
  }

  setExportedNames(windowId: number, project: ModProject | undefined): void {
    if (project) this.exportedAs.set(windowId, project);
    else this.exportedAs.delete(windowId);
  }

  /** The project file's stamp as the window last read or wrote it (null: there was no file). */
  stamp(windowId: number): string | null {
    return this.stamps.get(windowId) ?? null;
  }

  /** Record the stamp of the file the window just wrote. */
  setStamp(windowId: number, stamp: string | null): void {
    if (!this.projects.has(windowId)) return;
    this.stamps.set(windowId, stamp);
    this.saved.add(windowId);
  }

  /** Whether the file with the window's stamp is one it saved itself. */
  wroteStamp(windowId: number): boolean {
    return this.saved.has(windowId);
  }

  /**
   * The window's open project folder, if `projectDir` names it; otherwise an
   * error. Every handler that reads or writes inside a project calls this.
   */
  requireProject(windowId: number, projectDir: unknown): string {
    const open = this.projects.get(windowId);
    if (!open) throw new Error('No project is open in this window. Open the project again, then try again.');
    if (typeof projectDir !== 'string' || !sameFolder(projectDir, open)) {
      throw new Error('That folder is not the project open in this window. Open the project again, then try again.');
    }
    return open;
  }

  /** Record a mod folder (or zip) an export just wrote, so "Open folder" may show it. */
  wrote(path: string): void {
    this.written.add(resolve(path));
  }

  /**
   * Whether "Open folder" may show `path`: the window's open project folder,
   * or something an export wrote this session. Anything else the renderer
   * sends is refused.
   */
  mayShow(windowId: number, path: unknown): path is string {
    if (typeof path !== 'string' || !path) return false;
    const open = this.projects.get(windowId);
    if (open && sameFolder(path, open)) return true;
    for (const w of this.written) if (sameFolder(path, w)) return true;
    return false;
  }
}

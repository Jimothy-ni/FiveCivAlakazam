/**
 * The picture a development run takes of itself (FIVECAM_SMOKE_SHOT), Electron-free: once the page has drawn, never of an
 * empty window. A picture that could not be taken ends the run with exit code 1, so it does not count as a check passed.
 */

export interface SmokeShotDeps {
  /** Resolves once the page is loaded. */
  loaded: Promise<unknown>;
  /** Whether the page has drawn what it starts with. */
  drawn(): Promise<boolean>;
  picture(): Promise<{ png: Uint8Array; pixels: Uint8Array }>;
  save(picture: Uint8Array): Promise<void>;
  say(line: string): void;
}

/**
 * Asked of the page: whether the start page, or the page of the project this run was given, is there with its letters
 * and pictures loaded; and drawn, not only put into it.
 */
export function drawnScript(project: boolean): string {
  const heading = JSON.stringify(project ? 'editor-heading' : 'welcome-title');
  return `!!document.getElementById(${heading}) && [...document.images].every((i) => i.complete)
  && document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))`;
}

/** Whether every pixel (four bytes) is the same: the window's own colour, with nothing of the page on it yet. */
const isBlank = (pixels: Uint8Array): boolean => pixels.every((v, i) => v === pixels[i % 4]);

const LIMIT_MS = 30_000;
const LOOK_AGAIN_MS = 100;

/** Take the picture and save it; gives the exit code. */
export async function takeSmokeShot(deps: SmokeShotDeps, limitMs = LIMIT_MS): Promise<0 | 1> {
  let late: ReturnType<typeof setTimeout> | undefined;
  let over = false;
  const limit = new Promise<never>((_, fail) => {
    late = setTimeout(() => fail(new Error(`The page had not drawn after ${limitMs / 1000} seconds.`)), limitMs);
  });
  const take = async () => {
    await deps.loaded;
    while (!over) {
      // The first picture of a window can still be of what it showed before.
      const picture = (await deps.drawn()) ? await deps.picture() : undefined;
      if (over) return;
      if (picture && !isBlank(picture.pixels)) return deps.save(picture.png);
      await new Promise((r) => setTimeout(r, LOOK_AGAIN_MS));
    }
  };
  try {
    await Promise.race([take(), limit]);
    return 0;
  } catch (err) {
    deps.say(`No picture was taken: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  } finally {
    over = true;
    clearTimeout(late);
  }
}

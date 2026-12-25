/**
 * Main-process policies: image import limits,
 * window security, the IPC sender check, plain IPC errors,
 * MODS folder detection and the window background.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { PNG } from 'pngjs';
import { checkImportablePng, MAX_IMAGE_SIDE, readPngSize } from '../src/main/pngInfo';
import type { MenuItemConstructorOptions } from 'electron';
import { devRendererUrl, isAppUrl, menuTemplate, smokeShotPath, WINDOW_BACKGROUND, windowBackground } from '../src/main/windowPolicy';
import { ipcErrorMessage, cleanIpcError } from '../src/preload/ipcError';
import { civ5ModsCandidates, parseLibraryFolders } from '../src/main/civ5Mods';

function png(width: number, height: number): Buffer {
  const img = new PNG({ width, height });
  return PNG.sync.write(img);
}

/** A PNG header claiming a size, with no pixel data behind it. */
function headerOnly(width: number, height: number): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

describe('image import reads the size before decoding', () => {
  it('reads width and height from the header', () => {
    expect(readPngSize(png(3, 5))).toEqual({ width: 3, height: 5 });
    expect(readPngSize(Buffer.from('not a png at all, just text'))).toBeNull();
  });

  it('refuses a side over the limit without decoding it', async () => {
    // A real 20000 × 20000 image would need 1.6 GB to decode; the header alone is refused.
    await expect(checkImportablePng(headerOnly(MAX_IMAGE_SIDE + 1, 10))).rejects.toThrow(/at most 8192 pixels/);
  });

  it('accepts a normal PNG and refuses a broken one', async () => {
    await expect(checkImportablePng(png(4, 4))).resolves.toEqual({ width: 4, height: 4 });
    await expect(checkImportablePng(headerOnly(4, 4))).rejects.toThrow(/not a readable PNG/);
  });
});

describe('a packaged app ignores development settings and stays on its own page', () => {
  const env = { ELECTRON_RENDERER_URL: 'https://evil.example/', FIVECAM_SMOKE_SHOT: '/tmp/x.png' };

  it('obeys ELECTRON_RENDERER_URL and FIVECAM_SMOKE_SHOT only in development', () => {
    expect(devRendererUrl(true, env)).toBeUndefined();
    expect(smokeShotPath(true, env)).toBeUndefined();
    expect(devRendererUrl(false, env)).toBe('https://evil.example/');
    expect(smokeShotPath(false, env)).toBe('/tmp/x.png');
  });

  it('treats only the app page as the app (navigation and IPC senders)', () => {
    const fileApp = 'file:///opt/5cam/resources/app/out/renderer/index.html';
    expect(isAppUrl('file:///opt/5cam/resources/app/out/renderer/index.html#x', fileApp)).toBe(true);
    expect(isAppUrl('file:///etc/passwd', fileApp)).toBe(false);
    expect(isAppUrl('https://evil.example/', fileApp)).toBe(false);
    expect(isAppUrl(undefined, fileApp)).toBe(false);
    expect(isAppUrl('http://localhost:5173/src/x', 'http://localhost:5173/')).toBe(true);
    expect(isAppUrl('http://localhost:5174/', 'http://localhost:5173/')).toBe(false);
  });

  it('an address with a broken code is not the app page, and is refused rather than thrown at', () => {
    expect(isAppUrl('file:///%zz', 'file:///app/index.html')).toBe(false);
  });

  it('the packaged menu has no developer tools or reload', () => {
    const flat = JSON.stringify(menuTemplate(true, () => undefined));
    expect(flat).not.toMatch(/toggleDevTools|viewMenu|reload/i);
    expect(JSON.stringify(menuTemplate(false, () => undefined))).toMatch(/viewMenu/);
  });

  it('Undo and Redo in the Edit menu ask the window', () => {
    const asked: string[] = [];
    const edit = menuTemplate(true, (what) => asked.push(what)).find((m) => m.label === 'Edit')!.submenu as MenuItemConstructorOptions[];
    expect(edit.slice(0, 2).map((m) => [m.label, m.accelerator])).toEqual([['Undo', 'Ctrl+Z'], ['Redo', 'Ctrl+Y']]);
    for (const m of edit.slice(0, 2)) (m.click as () => void)();
    expect(asked).toEqual(['undo', 'redo']);
    expect(edit.map((m) => m.role)).not.toContain('undo');
  });

  it('the page CSP forbids plugins and a changed base URL', () => {
    const html = readFileSync(join(__dirname, '../src/renderer/index.html'), 'utf8');
    const csp = /Content-Security-Policy" content="([^"]*)"/.exec(html)![1]!;
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("default-src 'self'");
    // Values such as --cols come in as style attributes; a style element or a script in the page is refused.
    expect(csp).toContain("style-src 'self'; style-src-attr 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:;");
    expect(csp.replace("style-src-attr 'unsafe-inline'", '')).not.toContain('unsafe');
  });
});

describe('the window background matches the page colour of the style', () => {
  it('uses tokens.css --bg for light and dark', () => {
    const css = readFileSync(join(__dirname, '../src/renderer/public/house/tokens.css'), 'utf8');
    const light = /:root[^{]*\{[^}]*--bg:\s*(#[0-9a-f]+)/i.exec(css)![1];
    const dark = /\[data-theme="dark"\]\s*\{[^}]*--bg:\s*(#[0-9a-f]+)/i.exec(css)![1];
    expect(WINDOW_BACKGROUND.light).toBe(light);
    expect(WINDOW_BACKGROUND.dark).toBe(dark);
    expect(windowBackground(true)).toBe(dark);
  });
});

describe('IPC errors arrive without Electron\'s wrapper', () => {
  it('strips "Error invoking remote method" and the error name', () => {
    expect(ipcErrorMessage("Error invoking remote method 'project:open': Error: No 5CAM project was found.")).toBe(
      'No 5CAM project was found.'
    );
    expect(ipcErrorMessage("Error invoking remote method 'x': TypeError: bad")).toBe('bad');
    expect(ipcErrorMessage('Plain message')).toBe('Plain message');
    expect(cleanIpcError(new Error("Error invoking remote method 'a': Error: b")).message).toBe('b');
  });
});

describe('MODS folder detection', () => {
  it('tries the real (moved) Documents folder first on Windows', () => {
    const paths = civ5ModsCandidates({ platform: 'win32', home: 'C:/Users/me', env: {}, documents: 'D:/Docs' });
    expect(paths[0]).toContain('D:');
    expect(paths[0]).toContain('My Games');
  });

  it('reads Steam library folders, old and new formats', () => {
    const vdf = `"libraryfolders"
{
\t"0"
\t{
\t\t"path"\t\t"/home/me/.local/share/Steam"
\t}
\t"1"
\t{
\t\t"path"\t\t"/mnt/games/SteamLibrary"
\t}
}`;
    expect(parseLibraryFolders(vdf, 'linux')).toEqual(['/home/me/.local/share/Steam', '/mnt/games/SteamLibrary']);
    // The old format (a Windows file), read only when the file has no "path" key.
    expect(parseLibraryFolders('"LibraryFolders"\n{\n\t"1"\t\t"D:\\\\SteamLibrary"\n}', 'win32')).toEqual(['D:\\SteamLibrary']);
  });

  it('never takes an app id and size for a library, nor a relative path', () => {
    // The current format lists each app as "<id>" "<size>" in the same shape as the old format's libraries.
    const vdf = `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"/mnt/games/SteamLibrary"\n\t\t"apps"\n\t\t{\n\t\t\t"8930"\t\t"5368709120"\n\t\t\t"228980"\t\t"123"\n\t\t}\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"relative/lib"\n\t}\n}`;
    expect(parseLibraryFolders(vdf, 'linux')).toEqual(['/mnt/games/SteamLibrary']);
    // Steam escapes a quote and a backslash in a value.
    expect(parseLibraryFolders('"libraryfolders" { "0" { "path" "/mnt/my \\"games\\" \\\\ x" } }', 'linux')).toEqual(['/mnt/my "games" \\ x']);
    expect(parseLibraryFolders('"LibraryFolders"\n{\n\t"1"\t\t"\\\\\\\\server\\\\share"\n\t"2"\t\t"games"\n}', 'win32')).toEqual(['\\\\server\\share']);
  });

  it('looks for the Proton prefix in every Steam library', () => {
    const paths = civ5ModsCandidates({ platform: 'linux', home: '/home/me', env: {}, steamLibraries: ['/mnt/games/SteamLibrary'] });
    expect(paths.some((p) => p.startsWith(normalize('/mnt/games/SteamLibrary')) && p.includes('compatdata') && p.endsWith('MODS'))).toBe(true);
  });
});

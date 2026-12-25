/** The notices that ship with every package are the ones of the packages installed now (tools/third-party-notices.mjs). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { NOTICES_FILE, notices, shippedPackages } from '../tools/third-party-notices.mjs';

it('the notices file is what the script writes: run npm run notices after a package changes', () => {
  expect(readFileSync(join(__dirname, '..', NOTICES_FILE), 'utf8').replace(/\r\n/g, '\n')).toBe(notices());
});

it('covers what the installers and the AppImage add to the app, with the licence the LGPL parts need', () => {
  const made = notices();
  for (const name of ['NSIS 3', 'NSIS plug-in StdUtils', 'NSIS plug-in Nsis7z', 'NSIS plug-in WinShell', 'NSIS plug-in UAC', 'AppImageKit runtime', 'libnotify', 'libindicator'])
    expect(made, name).toMatch(new RegExp(`^${name}\\b[^\\n]*\\n[^\\n]+\\nSource: https://`, 'm'));
  expect(made).toMatch(/GNU LESSER GENERAL PUBLIC LICENSE\s+Version 2\.1/);
});

it('covers every package that ships, with its licence text', () => {
  expect(shippedPackages()).toEqual(expect.arrayContaining(['pngjs', 'react', 'react-dom', 'scheduler']));
  for (const name of [...shippedPackages(), 'electron', 'vite']) {
    const part = notices().split(new RegExp(`^${name} (?=\\d)`, 'm'))[1] ?? '';
    expect(part, name).toMatch(/Permission is hereby granted/);
    expect(part, name).toMatch(/Copyright/);
  }
});

it('covers every font the window loads, with its licence text', () => {
  const css = readFileSync(join(__dirname, '../src/renderer/public/house/tokens.css'), 'utf8');
  expect([...new Set([...css.matchAll(/url\("fonts\/(house-[a-z]+)/g)].map((m) => m[1]))].sort()).toEqual(['house-sans', 'house-serif']);
  for (const name of ['Merriweather', 'Public Sans']) {
    const part = notices().split(new RegExp(`^${name} \\(SIL Open Font License 1\\.1\\)`, 'm'))[1] ?? '';
    expect(part, name).toContain(`The ${name} Project Authors`);
    expect(part, name).toContain('SIL OPEN FONT LICENSE Version 1.1');
  }
});

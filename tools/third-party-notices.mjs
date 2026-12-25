#!/usr/bin/env node
/**
 * Writes THIRD-PARTY-NOTICES.txt: the licence of every outside package a FiveCivAlakazam package holds, copied from
 * node_modules. That is the production dependencies in package.json with all they depend on, Electron itself, and
 * Vite, whose few lines for loading a script later are in the built window code; then the window's fonts, and what electron-builder adds round
 * the app (PACKAGING below, by hand: none of it is in node_modules; its licence texts are in tools/licences). Test and
 * build tools are not in a package and are not listed. Chromium's own long notices are the file LICENSES.chromium.html in each package.
 *
 * usage: node tools/third-party-notices.mjs [--check]     (npm run notices; tests/third-party-notices.test.ts checks it)
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calledDirectly } from '../scripts/called-directly.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt';
const RULE = '='.repeat(80);

const text = (...path) => readFileSync(join(root, ...path), 'utf8').replace(/\r\n/g, '\n');
const manifest = (name) => JSON.parse(text('node_modules', name, 'package.json'));

/** The production dependencies and everything they depend on, by name. */
export function shippedPackages() {
  const found = new Set();
  const add = (names) => {
    for (const name of names) {
      if (found.has(name)) continue;
      found.add(name);
      add(Object.keys(manifest(name).dependencies ?? {}));
    }
  };
  add(Object.keys(JSON.parse(text('package.json')).dependencies));
  return [...found].sort();
}

function licenceOf(name) {
  const file = readdirSync(join(root, 'node_modules', name)).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
  if (!file) throw new Error(`${name} has no licence file in node_modules: add its notice by hand here`);
  const all = text('node_modules', name, file);
  // Vite's file goes on with the licences of the tools bundled into Vite, none of which reach a package.
  return (name === 'vite' ? all.split(/^# Licenses of bundled dependencies/m)[0].replace(/^# .*\n/, '') : all).trim();
}

/**
 * What the packages carry besides the app, for electron-builder 26 with its default tools. The Windows files' list is
 * the contents of a setup and a portable .exe; the AppImage's is from the code of electron-builder's AppImage target and
 * an AppImage made by it. `text`: a file in tools/licences, or `says`: the words in its place.
 */
const PACKAGING = [
  ['NSIS 3.0.4 (zlib/libpng)', 'The Windows setup and portable file are made with it: its own program and its plug-ins System, nsDialogs and nsExec.\nSource: https://nsis.sourceforge.io', { text: 'NSIS.txt' }],
  ['NSIS plug-in StdUtils (LGPL 2.1 or later)', 'In the Windows setup and portable file.\nSource: https://github.com/lordmulder/stdutils', { says: 'Copyright (C) 2004-2018 LoRd_MuldeR <MuldeR2@GMX.de>\n\nThe licence is at the end of this file.' }],
  ['NSIS plug-in Nsis7z 19.00, with 7-Zip (LGPL 2.1 or later)', 'In the Windows setup and portable file.\nSource: https://nsis.sourceforge.io/Nsis7z_plug-in and https://www.7-zip.org', { says: 'Copyright (c) 1999-2016 Igor Pavlov, Nik Medved, Marek Mizanin, Stuart Welch\n\nThe licence is at the end of this file.' }],
  ['NSIS plug-in WinShell', 'In the Windows setup.\nSource: https://nsis.sourceforge.io/WinShell_plug-in', { says: 'Its download holds no licence of its own. It is built with the plug-in interface of NSIS, whose licence is above.' }],
  ['NSIS plug-in UAC', 'In the Windows setup.\nSource: https://nsis.sourceforge.io/UAC_plug-in', { says: 'Its terms are in its download, on the page above.' }],
  ['AppImageKit runtime (MIT)', 'The start of the Linux AppImage, which opens the rest.\nSource: https://github.com/AppImage/AppImageKit', { text: 'AppImageKit.txt' }],
  ['squashfuse (BSD 2-Clause)', 'Part of the AppImage runtime.\nSource: https://github.com/vasi/squashfuse', { text: 'squashfuse.txt' }],
  ['XZ Utils, liblzma (public domain)', 'Part of the AppImage runtime.\nSource: https://tukaani.org/xz', { says: 'In the public domain.' }],
  ['libXss (MIT)', 'In the Linux AppImage.\nSource: https://xorg.freedesktop.org/releases/individual/lib/', { text: 'libXss.txt' }],
  ['libXtst (MIT and similar)', 'In the Linux AppImage.\nSource: https://xorg.freedesktop.org/releases/individual/lib/', { text: 'libXtst.txt' }],
  ['libnotify (LGPL 2.1 or later)', 'In the Linux AppImage.\nSource: https://download.gnome.org/sources/libnotify/', { says: 'Copyright 2004-2006 Christian Hammond\nCopyright 2006 John Palmieri\nCopyright 2010 Christian Persch\nCopyright 2004-2006 Mike Hearn <mike@navi.cx>\nCopyright 2010 Red Hat, Inc\n\nThe licence is at the end of this file.' }],
  ['GConf (LGPL 2 or later)', 'In the Linux AppImage.\nSource: https://download.gnome.org/sources/GConf', { says: 'Copyright (C) 1999, 2000, 2001, 2002, 2005 Red Hat Inc.\nCopyright (C) 2000-2008 Free Software Foundation, Inc.\nCopyright (C) 2008 Matthias Clasen <mclasen@redhat.com>\nCopyright (C) 2005 Novell, Inc\nCopyright (C) 2005 Mark McLoughlin\nCopyright (C) 2001 Sun Microsystems, Inc.\n\nThe licence, in its version 2.1, is at the end of this file.' }],
  ['libappindicator (LGPL 2.1, parts GPL 3)', 'In the Linux AppImage.\nSource: https://launchpad.net/libappindicator', { says: 'Copyright (C) 2009, 2010 Canonical Ltd.\n\nThe LGPL is at the end of this file. The GPL, version 3, is the file LICENSE.' }],
  ['libindicator (GPL 3)', 'In the Linux AppImage.\nSource: https://launchpad.net/libindicator', { says: 'Copyright 2009-2010 Ted Gould <ted@canonical.com>, Canonical Ltd.\n\nThe licence is the file LICENSE.' }],
];

/** The two fonts the window's style brings (src/renderer/public/house/fonts), with their licences beside them. */
const FONTS = [
  ['Merriweather (SIL Open Font License 1.1)', 'What is read: headings, paragraphs and lists. A changed copy, under another name.\nSource: https://github.com/EbenSorkin/Merriweather4', 'OFL-Merriweather.txt'],
  ['Public Sans (SIL Open Font License 1.1)', 'Everything else: buttons, boxes and labels. A changed copy, under another name.\nSource: https://github.com/uswds/public-sans', 'OFL-Public-Sans.txt'],
];

export function notices() {
  const entry = (name, use) => {
    const { version, license } = manifest(name);
    return [RULE, `${name} ${version} (${license})`, use, RULE, '', licenceOf(name), ''].join('\n');
  };
  const packed = ([name, use, { text: file, says }]) =>
    [RULE, name, use, RULE, '', file ? text('tools', 'licences', file).trim() : says, ''].join('\n');
  return [
    'FiveCivAlakazam: notices of the software it is built with',
    '',
    'FiveCivAlakazam itself is free software under the GNU General Public License, version 3 or later: see the file',
    'LICENSE. The packages below are the work of others and are included under their own licences.',
    '',
    'The Chromium browser engine and the libraries inside Electron have their own notices, in the file',
    'LICENSES.chromium.html that comes with the app.',
    '',
    'This file is written by "npm run notices". Do not edit it by hand.',
    '',
    entry('electron', 'The program the app runs in.'),
    ...shippedPackages().map((name) => entry(name, 'Part of the app.')),
    entry('vite', 'A few lines of it, which load parts of the window when they are needed.'),
    ...FONTS.map(([name, use, file]) => packed([name, use, { says: text('src', 'renderer', 'public', 'house', 'fonts', file).trim() }])),
    ...PACKAGING.map(packed),
    packed(['GNU Lesser General Public License, version 2.1', 'For the parts above that name it.', { text: 'LGPL-2.1.txt' }]),
  ].join('\n');
}

if (calledDirectly(import.meta.url)) {
  const made = notices();
  if (process.argv.includes('--check')) {
    if (text(NOTICES_FILE) !== made) {
      console.error(`${NOTICES_FILE} is out of date: run npm run notices`);
      process.exit(1);
    }
  } else writeFileSync(join(root, NOTICES_FILE), made);
}

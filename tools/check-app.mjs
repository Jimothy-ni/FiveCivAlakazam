/**
 * A walk through the built app, for what only a drawn page shows: `npm run check:app -- <a new folder>`. Linux.
 *
 * It opens every page, makes one new item of every kind and one change of every kind, goes through all their tabs with
 * every fold open, and looks at each at two sizes of the window, with the usual text and with text twice as large. An
 * error, a word broken inside, something wider than its part of the window and an empty window are faults: they are listed
 * once each with a picture, and the run ends with 1. It is not part of `npm test`: it takes some minutes.
 *
 * Everything it and the app write goes into the folder it is given, which must be new or empty. The app runs with a home
 * folder of its own there, so your settings, projects and mods are not touched.
 *
 * `--only start|new|changes|pages|examples` (several with commas) walks a part.
 */

import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calledDirectly } from '../scripts/called-directly.mjs';
import { sleep, startApp } from './app-check/browser.mjs';
import { openFolds, pageFaults } from './app-check/faults.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SIZES = [[1100, 700, 100], [1440, 900, 100], [1100, 700, 200], [1440, 900, 200]];
const PARTS = ['start', 'new', 'changes', 'pages', 'examples'];
const TABS = '#main [role="tablist"][aria-label="Sections"] [role="tab"]';

/** `faults`: where (page, tab and size) something new is wrong, and what. The same again on a later page is only counted. */
async function walk(out, parts, tell) {
  const faults = [];
  const seen = new Map();
  let looks = 0;
  let app;
  const click = async (selector, i = 0) => {
    const found = await app.run(`(s, i) => { const e = [...document.querySelectorAll(s)].filter((x) => x.checkVisibility())[i]; e?.click(); return !!e; }`, selector, i);
    if (!found) throw new Error(`There is no “${selector}” to press.`);
    await sleep(120);
  };
  const names = (selector) => app.run(`(s) => [...document.querySelectorAll(s)].filter((x) => x.checkVisibility()).map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`, selector);

  /** Looks at the page as it stands, at every size. */
  const look = async (where, part = '#main') => {
    looks++;
    await app.run(openFolds.toString(), part);
    for (const [width, height, text] of SIZES) {
      await app.size(width, height, text);
      const all = [...(await app.run(pageFaults.toString())), ...app.takeErrors().map((e) => `error: ${e.slice(0, 500)}`)];
      const found = all.filter((f) => !seen.has(f));
      for (const f of all) seen.set(f, (seen.get(f) ?? 0) + 1);
      if (found.length === 0) continue;
      const at = `${where}, ${width}×${height}, text ${text}%`;
      const picture = `${String(faults.length + 1).padStart(3, '0')}.png`;
      await app.picture(join(out, picture));
      faults.push({ at, picture, found });
      tell(`${at} (${picture})\n${found.map((f) => `  ${f}`).join('\n')}`);
    }
    await app.size(...SIZES[0]);
  };
  const tabs = async (where) => {
    const list = await names(TABS);
    if (list.length === 0) return look(where);
    for (const [i, name] of list.entries()) {
      await click(TABS, i);
      await look(`${where}, ${name}`);
    }
  };
  const start = async (home, project) => {
    app = await startApp({ root, home: join(out, home), project });
    await app.size(...SIZES[0]);
    // Rows out of sight are not laid out until they are scrolled to: here all are, so all are looked at.
    await app.run(`() => { const s = new CSSStyleSheet(); s.replaceSync('* { content-visibility: visible !important }'); document.adoptedStyleSheets = [s]; }`);
  };
  const stop = async () => {
    const said = await app.close();
    app = undefined;
    if (said.length) {
      faults.push({ at: 'the main process', picture: '', found: said });
      tell(said.join('\n'));
    }
  };

  try {
    if (parts.some((p) => p !== 'examples')) {
      await start('home');
      await app.until(`() => !!document.querySelector('.fc-app h1, .fc-app h2')`, 'the start page');
      if (parts.includes('start')) await look('Start page', '.fc-app');
      const made = await app.run(`() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Create project'); b?.click(); return !!b; }`);
      if (!made) throw new Error('The start page has no “Create project”.');
      await app.until(`() => !!document.querySelector('#side')`, 'the new project');
      const add = async (fold) => {
        await click('#components-body .rj-add');
        await app.run(`(id) => { document.getElementById(id).open = true; }`, fold);
        await app.run(openFolds.toString(), '#main');
      };
      const kinds = async (fold, name) => {
        await add(fold);
        return app.run(`(name) => [...document.querySelectorAll('[data-' + name + ']')].map((b) => b.dataset[name])`, name);
      };
      if (parts.includes('new')) {
        for (const kind of await kinds('page:add:create', 'create')) {
          await add('page:add:create');
          await click(`[data-create="${kind}"]`);
          await app.until(`() => !!document.querySelector('#editor-heading')`, `a new ${kind}`);
          await tabs(`New: ${kind}`);
        }
      }
      if (parts.includes('changes')) {
        for (const kind of await kinds('page:add:changes', 'change')) {
          await add('page:add:changes');
          await click(`[data-change="${kind}"]`);
          await look(`Change a game item: ${kind}`);
          await click('[data-field="row"] .rj-browse-row');
          await click('.fc-change-item > .rj-btn');
          await tabs(`Change: ${kind}`);
        }
      }
      if (parts.includes('pages')) {
        await add('page:add:changes');
        await look('Add to your mod');
        for (const [i, name] of (await names('#side [aria-label="Places"] button')).entries()) {
          await click('#side [aria-label="Places"] button', i);
          // One that never comes is looked at as it is: an empty page is a fault to list, not the end of the walk.
          await app.until(`() => !!document.querySelector('#editor-heading') && !document.querySelector('#main > p[role="status"]')`, name).catch(() => undefined);
          if (await app.run(`() => !!document.querySelector('.gt-browse')`)) {
            // Each topic with its lists, and the first item of its first list.
            for (const [t, topic] of (await names('.gt-browse .rj-browse-topics > button')).entries()) {
              await click('.gt-browse .rj-browse-topics > button', t);
              await click('.gt-rows .rj-browse-row');
              await look(`${name}: ${topic}`);
            }
          } else {
            const topics = await names('#main .rj-browse-list[aria-label^="Topics"] .rj-browse-row');
            if (topics.length === 0) await tabs(name);
            for (const [t, topic] of topics.entries()) {
              await click('#main .rj-browse-list[aria-label^="Topics"] .rj-browse-row', t);
              await look(`${name}: ${topic}`);
            }
          }
        }
        await click('#side [aria-label="Places"] button');
        for (const [i, name] of (await names('#preview [role="tab"]')).entries()) {
          await click('#preview [role="tab"]', i);
          await look(`Preview: ${name}`, '#preview');
        }
      }
      await stop();
    }
    if (parts.includes('examples')) {
      for (const example of readdirSync(join(root, 'examples'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
        const home = `home-${example}`;
        const project = join(out, home, 'Documents', example);
        cpSync(join(root, 'examples', example), project, { recursive: true });
        await start(home, project);
        await app.until(`() => !!document.querySelector('#component-rows button')`, `the example ${example}`);
        for (const [i, name] of (await names('#component-rows button')).entries()) {
          await click('#component-rows button', i);
          await tabs(`${example}: ${name}`);
        }
        await stop();
      }
    }
  } catch (error) {
    // Where the walk cannot go on; what it found before is still listed.
    const found = [`stopped here: ${error.message}`];
    faults.push({ at: `After ${looks} looks`, picture: '', found });
    tell(found[0]);
  } finally {
    await app?.close();
  }
  return { faults, looks, seen };
}

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--only');
  const parts = at < 0 ? PARTS : (args.splice(at, 2)[1] ?? '').split(',');
  const wrong = parts.filter((p) => !PARTS.includes(p));
  if (args.length !== 1 || args[0].startsWith('-') || wrong.length) {
    throw new Error(`Use: npm run check:app -- <a new folder> [--only ${PARTS.join(',')}]`);
  }
  if (process.platform !== 'linux') throw new Error('This check runs on Linux only: elsewhere the app cannot run without a window on the screen.');
  if (!existsSync(join(root, 'out', 'main', 'index.js'))) throw new Error('The app is not built. Run: npm run build');
  const given = resolve(args[0]);
  mkdirSync(given, { recursive: true });
  if (readdirSync(given).length) throw new Error(`${given} is not empty. Give a new folder.`);
  const out = realpathSync(given);
  const { faults, looks, seen } = await walk(out, parts, (line) => console.log(line));
  const looked = `${looks} ${looks === 1 ? 'page or tab' : 'pages and tabs'}`;
  const words = faults.length ? `Faults in ${looked} at ${SIZES.length} sizes: see ${join(out, 'faults.txt')} and the pictures beside it.` : `${looked}, each at ${SIZES.length} sizes: nothing wrong.`;
  writeFileSync(join(out, 'faults.txt'), [words, ...faults.map((f) => `${f.at}${f.picture && ` (${f.picture})`}\n${f.found.map((x) => `  ${x}${seen.get(x) > 1 ? ` (${seen.get(x)} times)` : ''}`).join('\n')}`)].join('\n\n') + '\n');
  console.log(words);
  process.exitCode = faults.length ? 1 : 0;
}

if (calledDirectly(import.meta.url)) {
  // Stopped by hand: the app's programs end with this one.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(130));
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

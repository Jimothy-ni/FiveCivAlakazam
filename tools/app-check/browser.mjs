/** The built app, started without a window on the screen and driven over Chromium's own debugging protocol (no package needed). Linux. */

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((done, failed) => {
    socket.onopen = done;
    socket.onerror = () => failed(new Error('The app does not answer.'));
  });
  let last = 0;
  const waiting = new Map();
  const heard = [];
  // The window may stop while something is asked of it: what waits is told, or the check would wait for ever.
  socket.onclose = () => {
    for (const { failed } of waiting.values()) failed(new Error('The app ended while it was being checked.'));
    waiting.clear();
  };
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return heard.forEach((listen) => listen(message));
    const { done, failed } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) failed(new Error(message.error.message));
    else done(message.result);
  };
  return {
    on: (listen) => heard.push(listen),
    close: () => socket.close(),
    send: (method, params = {}) => new Promise((done, failed) => {
      if (socket.readyState !== WebSocket.OPEN) return failed(new Error('The app has ended.'));
      waiting.set(++last, { done, failed });
      socket.send(JSON.stringify({ id: last, method, params }));
    }),
  };
}

/**
 * Starts the app of `root` (its `out/` built) with everything it keeps in `home`, a new folder: settings, projects and
 * scratch files. `project`: a project folder to open. Every program started ends with `close`, or with this one.
 */
export async function startApp({ root, home, project }) {
  const places = { XDG_CONFIG_HOME: 'config', XDG_CACHE_HOME: 'cache', XDG_DATA_HOME: 'data', XDG_RUNTIME_DIR: 'run', TMPDIR: 'tmp' };
  for (const name of ['Documents', ...Object.values(places)]) mkdirSync(join(home, name), { recursive: true, mode: 0o700 });
  writeFileSync(join(home, 'config', 'user-dirs.dirs'), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
  const env = { PATH: process.env.PATH, LANG: 'en_US.UTF-8', HOME: home, ...Object.fromEntries(Object.entries(places).map(([k, name]) => [k, join(home, name)])) };
  // Chromium puts a socket there, whose path may have 107 letters at most: the folder by a short name, from where the app runs.
  env.TMPDIR = '/proc/self/cwd/tmp';
  if (project) env.FIVECAM_OPEN_PROJECT = project;
  const electron = createRequire(join(root, 'package.json'))('electron');
  // The programs Chromium starts are of one group with it, so that all of them can be ended.
  const app = spawn(electron, ['--ozone-platform=headless', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', '--remote-debugging-port=0', root], { env, cwd: home, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  let ended = '';
  app.stdout.on('data', (text) => (said += text));
  app.stderr.on('data', (text) => (said += text));
  app.on('error', (error) => (ended = error.message));
  app.on('exit', (code, signal) => (ended = `it ended with ${code ?? signal}`));
  const end = () => {
    try {
      process.kill(-app.pid, 'SIGKILL');
    } catch {
      // All of them have ended.
    }
  };
  process.on('exit', end);

  const window = pathToFileURL(join(root, 'out', 'renderer')).href;
  let address;
  for (let i = 0; i < 300 && !address && !ended; i++) {
    await sleep(100);
    const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(said)?.[1];
    if (!port) continue;
    const pages = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []);
    address = pages.find((p) => p.type === 'page' && p.url.startsWith(window))?.webSocketDebuggerUrl;
  }
  if (!address) {
    end();
    throw new Error(`The app did not start${ended ? `: ${ended}` : ' in 30 seconds'}.\n${said.slice(-2000)}`);
  }
  const page = await connect(address);

  /** What went wrong in the window since it was last asked. */
  let errors = [];
  page.on(({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    else if (method === 'Log.entryAdded' && params.entry.level === 'error') errors.push(params.entry.text);
    else if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map((a) => a.value ?? a.description).join(' '));
  });
  await page.send('Runtime.enable');
  await page.send('Log.enable');
  await page.send('Page.enable');
  await page.send('DOM.enable');
  await page.send('CSS.enable');

  /** Runs `source`, a function's text, in the page with `args`, and gives what it returns. */
  const run = async (source, ...args) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression: `(${source})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  return {
    run,
    takeErrors: () => errors.splice(0),
    until: async (source, what) => {
      for (let i = 0; i < 300; i++) {
        if (await run(source)) return;
        await sleep(100);
      }
      throw new Error(`Waited 30 seconds for ${what}.`);
    },
    /** The window's size, and its text in percent: the browser's own setting, which the page's sizes in em follow. */
    async size(width, height, text) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await page.send('Page.setFontSizes', { fontSizes: { standard: (16 * text) / 100, fixed: (13 * text) / 100 } });
    },
    picture: async (file) => writeFileSync(file, Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')),
    async close() {
      page.close();
      end();
      for (let i = 0; i < 100 && !ended; i++) await sleep(50);
      process.off('exit', end);
      // What the main process printed of its own faults.
      return said.split('\n').filter((line) => /Uncaught|Unhandled|^\s*(?:\w*Error): /.test(line));
    },
  };
}

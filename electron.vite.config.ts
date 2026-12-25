import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';
import { resolve } from 'node:path';

/**
 * While developing only: Vite puts the stylesheets into the page as style elements, which the page's own content policy
 * refuses (src/renderer/index.html). The built app has them as files, and keeps the policy as it is written.
 */
const devStyles: Plugin = {
  name: '5cam-dev-styles',
  apply: 'serve',
  transformIndexHtml: (html) => html.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"),
};

export default defineConfig({
  // (The dependencies of main and preload stay out of their bundles: electron-vite's default.)
  main: {
    // The worker that reads the game leaders' words (src/main/leaderLinesWorker.ts) is an entry of its own, built beside
    // index.js, so it runs in its own thread with a memory cap and a time limit (src/main/leaderLinesService.ts).
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          leaderLinesWorker: resolve(__dirname, 'src/main/leaderLinesWorker.ts'),
          // The export's build runs in a thread of its own too, so the window stays responsive (src/main/exportBuild.ts).
          exportWorker: resolve(__dirname, 'src/main/exportWorker.ts'),
          // Another mod's files are read in one as well, ended when its time or memory is up (src/main/otherModRead.ts).
          otherModWorker: resolve(__dirname, 'src/main/otherModWorker.ts'),
          // So is a large map script or model file of the project itself, when the project opens (src/main/sourceInfo.ts).
          sourceInfoWorker: resolve(__dirname, 'src/main/sourceInfoWorker.ts'),
        },
      },
    },
  },
  preload: {},
  renderer: {
    plugins: [react(), devStyles],
  },
});

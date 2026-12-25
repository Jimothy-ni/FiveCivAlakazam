import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The renderer in a plain browser with a stub bridge (see preview.ts).
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: fileURLToPath(new URL('../../src/renderer/public', import.meta.url)),
  plugins: [react()],
  server: { port: 5199, strictPort: true, host: '127.0.0.1' },
  build: { target: 'es2022' },
});

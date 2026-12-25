import { configDefaults, defineConfig } from 'vitest/config';

// Tests run in node by default; renderer tests opt into jsdom with a
// `// @vitest-environment jsdom` docblock at the top of the file. The setup
// file runs before every test file in either environment (tests/support/setup.ts
// says what it does).
export default defineConfig({
  test: {
    environment: 'node',
    // A hidden folder may hold another copy of the project: its tests are not this one's.
    exclude: [...configDefaults.exclude, '**/.*/**', 'out/**'],
    setupFiles: ['tests/support/setup.ts'],
    // Long, for the slow computers of a CI run: a test that hangs is still stopped.
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});

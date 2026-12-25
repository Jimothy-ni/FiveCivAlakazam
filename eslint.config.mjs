import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  {
    // Build output, dependencies, and the largest machine-generated catalog (linting its thousands of
    // lines adds time, not safety: gen:civ5db owns it; the other generated files are linted), the files of the
    // app's style, which are not edited here, and hidden folders.
    ignores: ['out/**', 'dist/**', 'node_modules/**', 'src/core/schema/civ5db.generated.ts', 'src/renderer/public/house/**', '.*/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    rules: {
      // The project's deliberate escape hatch for the few in-bounds index
      // assertions and union-spread casts; allow `!` but keep everything else.
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // Node build/setup scripts run outside the TS program; give them Node globals.
    files: ['**/*.mjs', 'scripts/**', 'tools/**'],
    languageOptions: { globals: globals.node },
  },
  {
    // Tests legitimately stub browser/global objects (window.fiveCam, globalThis).
    files: ['tests/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  }
);

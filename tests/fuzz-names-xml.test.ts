// @vitest-environment jsdom
// (jsdom for DOMParser: a strict XML parser that reports malformed input.)
import { describe, expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { newProject, newBuilding } from '../src/core/factory';
import { WEIRD_NAMES, displayName } from './support/weirdNames';

/** Collapse runs of whitespace, as the comparison of names in text needs. */
const squash = (s: string) => s.replace(/\s+/g, ' ');

describe('fuzz: weird component names in the generated XML', () => {
  for (const name of WEIRD_NAMES) {
    it(`writes well-formed XML that carries ${displayName(name)} back out`, () => {
      const project = newProject('Fuzz', 'T');
      const b = newBuilding(name);
      b.row = { ...b.row, new: 'BUILDING_LIBRARY' };
      project.components.push(b);

      const xmlFiles = generateMod(project).files.filter((f) => f.path.endsWith('.xml'));
      expect(xmlFiles.length).toBeGreaterThan(0);

      let text = '';
      for (const f of xmlFiles) {
        const doc = new DOMParser().parseFromString(f.content, 'application/xml');
        expect(doc.getElementsByTagName('parsererror'), `${f.path} is not well-formed XML`).toHaveLength(0);
        text += `${doc.documentElement.textContent ?? ''}\n`;
      }
      // The name comes back out as the same text: escaped on the way in, not
      // mangled or dropped.
      if (name.trim()) expect(squash(text)).toContain(squash(name.trim()));
    });
  }
});

/**
 * The app's own stylesheet.
 * jsdom draws nothing, so these read the rules themselves.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const css = ['styles.css', 'start.css'].map((f) => readFileSync(join(root, 'src/renderer/src', f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
/** The declarations of the rule whose selector list is exactly `selector`. */
const rule = (selector: string) => {
  const at = css.split('}').find((r) => r.split('{')[0]!.trim() === selector);
  return at?.split('{')[1] ?? null;
};

describe('styles.css', () => {
  it('chooser entries fit the editor and wrap long names', () => {
    expect(css).not.toContain('fc-add-menu');
    expect(rule('.fc-goal :is(.rj-btn, .rj-add)')).toContain('max-width: 100%');
    expect(rule('.fc-goal :is(.rj-btn, .rj-add)')).toContain('white-space: normal');
    expect(rule('.fc-goal')).toContain('overflow-wrap: anywhere');
  });

  it('never hides the focus ring; a focused pane gets one, drawn inside', () => {
    expect(css).not.toMatch(/outline:\s*(none|0)\b/);
    expect(rule('.fc-split > :focus-visible')).toMatch(/outline-offset:\s*calc\(-1/);
    expect(rule('.fc-file:focus-visible')).toMatch(/outline:/);
  });

  it('begins every control of a row of fields on one line, beside a taller one too', () => {
    expect(rule('.rj-form-grid > .rj-field > :not(.rj-name, .rj-hint, .rj-note, .rj-error, .rj-value)')).toMatch(/align-self:\s*start/);
  });

  it('has a note class for notes outside a Field', () => {
    expect(rule('.fc-note')).toMatch(/color:\s*var\(--muted\)/);
  });

  it('uses the wide rail and lets a stacked or zoomed view scroll', () => {
    const app = readFileSync(join(root, 'src/renderer/src/App.tsx'), 'utf8');
    expect(app).toContain('rj-wide-rail');
    expect(rule('.fc-split')).not.toContain('grid-template-columns');
    expect(css).toMatch(/@media \(max-width: 720px\)\s*\{\s*\.fc-app:has\(> \.fc-split\)\s*\{[^}]*overflow: visible/);
  });

  it('keeps custom controls usable with a mouse, touch and long labels', () => {
    expect(rule('.fc-app')).toContain('--fc-target: 24px');
    expect(css).toMatch(/@media \(pointer: coarse\)[^}]*--fc-target: 44px/);
    expect(rule('.fc-contents a')).toContain('min-height: var(--fc-target)');
    expect(rule('.fc-picker-list .rj-item')).toContain('overflow-wrap: anywhere');
    expect(rule('.fc-file .fc-hit')).not.toContain('--accent');
  });

  it('every width query is one the window can reach with View › Zoom', () => {
    // A query narrower than the window's minimum width (1100 px) is right too: View ›
    // Zoom in (Chromium, up to 500%) narrows the page, so at 200% the smallest window is 550 CSS px and the
    // stacked layout (720 px) is what a zoomed user sees. A query no zoom reaches is still dead code.
    const main = readFileSync(join(root, 'src/main/index.ts'), 'utf8');
    const minWidth = Number(/minWidth:\s*(\d+)/.exec(main)![1]);
    const narrowest = minWidth / 5;
    const files = readdirSync(join(root, 'src/renderer/src')).filter((f) => f.endsWith('.css'));
    const widths = files.flatMap((f) => [...readFileSync(join(root, 'src/renderer/src', f), 'utf8').matchAll(/@media[^{]*?(?:max-width:\s*|width\s*[<>]=?\s*)(\d+)px/g)].map((m) => Number(m[1])));
    expect(widths.length).toBeGreaterThan(0);
    expect(widths.filter((w) => w < narrowest)).toEqual([]);
  });

  it('the side list scrolls as one column: no part of it is a window of its own', () => {
    // The component list must not be squeezed to under four rows at 800–1024 px: a fixed-height
    // panel let only the rows scroll. Every section takes the height of what it holds; the column (#side) scrolls.
    expect(rule('.fc-side-inner > .rj-panel')).toMatch(/height:\s*auto/);
    expect(rule('.fc-side-inner .rj-panel-body')).toMatch(/overflow-y:\s*visible/);
    expect(rule('.fc-side .rj-browse-list')).toMatch(/overflow:\s*visible/);
    expect(css).not.toMatch(/#component(s-body|-rows)[^{]*\{[^}]*(overflow|max-height|min-height)/);
    const sidebar = readFileSync(join(root, 'src/renderer/src/Sidebar.tsx'), 'utf8');
    const sections = [...sidebar.matchAll(/className="(rj-panel-section[^"]*)"/g)].map((m) => m[1]);
    expect(sections.length).toBe(3);
    expect(sections.every((c) => c!.includes('rj-fit-content'))).toBe(true);
  });

  it('spacing comes from the scale, and no magic height', () => {
    // Padding, margins and gaps in px other than 0 and the 1px rule lines.
    const offScale = [...css.matchAll(/(?:padding|margin|gap)[a-z-]*:\s*([^;]+);/g)]
      .map((m) => m[1]!)
      .filter((v) => /\b(?!0px)(?!1px)\d+(\.\d+)?(px|rem)\b/.test(v));
    expect(offScale).toEqual([]);
    expect(css).not.toMatch(/calc\(100vh - \d+px\)/);
  });

  it('every app class the shell uses is defined, and every one defined is used', () => {
    const shell = ['App.tsx', 'UndoRedo.tsx', 'Sidebar.tsx', 'PreviewPane.tsx', 'Welcome.tsx', 'StartPanel.tsx', 'ProjectControls.tsx', 'NewProject.tsx', 'ThemeChoice.tsx', 'YourProjects.tsx', 'ExampleCards.tsx', 'ExportMessage.tsx', 'ui.tsx', 'PicturePicker.tsx', 'MediaPage.tsx'].map((f) => readFileSync(join(root, 'src/renderer/src', f), 'utf8'));
    const editors = readdirSync(join(root, 'src/renderer/src/editors'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => readFileSync(join(root, 'src/renderer/src/editors', f), 'utf8'));
    const used = new Set([...shell.join('\n').matchAll(/\bfc-[a-z-]+/g)].map((m) => m[0]));
    const usedAnywhere = new Set([...[...shell, ...editors, ...['RuleBrowser.tsx', 'terms.tsx'].map((f) => readFileSync(join(root, 'src/renderer/src', f), 'utf8'))].join('\n').matchAll(/\bfc-[a-z-]+/g)].map((m) => m[0]));
    const defined = new Set([...css.matchAll(/\.(fc-[a-z-]+)/g)].map((m) => m[1]!));
    expect([...used].filter((c) => !defined.has(c)).sort()).toEqual([]);
    expect([...defined].filter((c) => !usedAnywhere.has(c)).sort()).toEqual([]);
  });

  it('shows white and black art on the checkerboard: both of its colours stand out from each', () => {
    const colours = [...rule('.fc-icon-thumb.rj-checker:has(img),\n.fc-picture-preview.rj-checker,\n.fc-picture-full.rj-checker,\ncanvas.rj-checker')!.matchAll(/#([0-9a-f]{2})\1\1\b/g)].map((m) => parseInt(m[1]!, 16) / 255);
    expect(colours).toHaveLength(2);
    for (const c of colours) {
      const light = c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      expect(1.05 / (light + 0.05)).toBeGreaterThan(3);
      expect((light + 0.05) / 0.05).toBeGreaterThan(3);
    }
  });

  it('text grows with the browser’s own size and has the weights the fonts hold', () => {
    const all = readdirSync(join(root, 'src/renderer/src')).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(root, 'src/renderer/src', f), 'utf8')).join('\n');
    expect(all.match(/font(?:-size)?:[^;]*\dpx/g)).toBeNull();
    expect(all.match(/font-weight:(?! (?:400|600|700|normal);)[^;]*/g)).toBeNull();
    // The style sizes and spaces the page itself: nothing of that kind is set on it here.
    expect(rule('html,\nbody,\n#root')).not.toMatch(/margin|font/);
  });

  it('takes no name the style uses for a property of its own', () => {
    const all = readdirSync(join(root, 'src/renderer/src')).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(root, 'src/renderer/src', f), 'utf8')).join('\n');
    const own = [...all.matchAll(/(?<![\w(-])(--[a-z-]+)\s*:/g)].map((m) => m[1]!);
    // The last ones are the style's own, for the app to set: its guides say so (Browse: the columns and the height of a list).
    expect([...new Set(own)].filter((n) => !/^--(?:fc-|picture-|split-h$|page-max$|col-min$|topbar-h$|browse-cols$|browse-cols-mid$|browse-h$)/.test(n))).toEqual([]);
  });

  it('types no plus or arrow on a control: the style draws them', () => {
    const files = readdirSync(join(root, 'src/renderer/src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
    const typed = files.flatMap((f) => readFileSync(join(root, 'src/renderer/src', f), 'utf8').split('\n')
      .filter((line) => !/^\s*(?:\*|\/\/|\/\*)/.test(line) && /['"`>“]\+ [A-Z$]|^\s+\+ [A-Z{]|[▸▾▲▼►◄✓✕←]/.test(line)).map((line) => `${f}: ${line.trim()}`));
    expect(typed).toEqual([]);
  });

  it('keeps Remove away from the button beside it', () => {
    expect(rule('.fc-apart')).toMatch(/margin-inline-start:\s*var\(--space-24\)/);
  });
});

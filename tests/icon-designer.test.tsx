// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { newCivilization, newProject } from '../src/core/factory';
import { motifs } from '../src/renderer/src/emblem';
import { click, mountApp } from './support/renderer';

it('applies the emblem and its separate white symbol together, and reopens the motif', async () => {
  const project = newProject('Icons', 'Test');
  project.components.push(newCivilization('Atlantis'));
  const saveMedia = vi.fn(async (_dir: string, name: string) => ({
    id: name, fileName: name, originalName: name, width: 512, height: 512,
  }));
  const gradient = () => ({ addColorStop() {} });
  const paints: string[] = [];
  const shown: number[] = [];
  const brush = {
    createLinearGradient: gradient, createRadialGradient: gradient, createConicGradient: gradient,
    getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4).fill(255) }),
    putImageData: (picture: { width: number }) => { shown.push(picture.width); },
    fill(path: { d?: string }) { if (path?.d) paints.push(path.d); },
  };
  const context = new Proxy(brush, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
  vi.stubGlobal('ImageData', class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} });
  vi.stubGlobal('Path2D', class { constructor(public d: string) {} });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) =>
    cb({ arrayBuffer: async () => Uint8Array.of(7).buffer } as Blob));
  try {
    const c = await mountApp(project, { saveMedia });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Atlantis'))!);
    const open = () => click(c.querySelector('[data-field="assets.icon"] .fc-design button')!);
    await open();
    await click(c.querySelector('.fc-studio [aria-label="Falcon"]')!);
    // The small preview is made by the export's own shrinking, not by the canvas.
    expect(shown.at(-1)).toBe(32);
    expect(paints.at(-1)).toBe(paints.at(-2));
    expect(paints.at(-1)).not.toBe(paints[0]);
    await click(c.querySelector('.fc-studio .rj-actions button:last-child')!);
    expect(saveMedia.mock.calls.map((call) => call[1])).toEqual(['Falcon medallion.png', 'Falcon map symbol.png']);
    expect(c.querySelector('[data-field="assets.icon"]')?.textContent).toContain('Falcon medallion');
    expect(c.querySelector('[data-field="assets.alphaIcon"]')?.textContent).toContain('Falcon map symbol');
    await open();
    expect(c.querySelector('.fc-motifs [aria-pressed="true"]')?.getAttribute('aria-label')).toBe('Falcon');
    await click(c.querySelector('.fc-studio .rj-actions button')!);
    expect(saveMedia).toHaveBeenCalledTimes(2);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it('the first symbol, a sun, is one shape with 16 rays: a disc apart from 12 rays, white on blue, is a party emblem', () => {
  const sun = motifs.Sun!;
  expect(sun.match(/M/g)).toHaveLength(1);
  // Straight rays by a line up and a line down, wavy ones by two curves.
  expect(sun.match(/L/g)!.length / 2 + sun.match(/Q/g)!.length / 2).toBe(16);
});

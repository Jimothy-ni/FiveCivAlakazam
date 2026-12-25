// @vitest-environment jsdom
/**
 * Health's "Not tried in a game yet": the game
 * tests the mod's content needs, each with what to do in plain words and the
 * result to expect folded under "What should happen"; the tests every mod shares
 * in a fold of their own. The words are checked by tests/game-tests.test.ts, and
 * with the rest of Health by tests/beginner-words.test.tsx.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { click, mountApp, unmountAll, waitForFrame } from './support/renderer';
import { loadProject } from '../src/core/migrate';
import { gameTestGroups, gameTestsFor } from '../src/core/gameTests';

describe('Health, Not tried in a game yet', () => {
  it('folds the example civilization\'s game tests by the item that needs them', async () => {
    const project = loadProject(JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/examples/frontier-folk/project.5cam.json'), 'utf8')));
    const c = await mountApp(project);
    await waitForFrame();
    await click(Array.from(c.querySelectorAll('#preview [role=tab]')).find((t) => t.textContent?.startsWith('Health')) as HTMLElement);
    await waitForFrame();
    expect(c.querySelector('#preview .rj-ok, #preview .rj-bad')!.textContent).toMatch(/^You can export\.|block/);
    const section = c.querySelector('#preview [aria-labelledby=game-tests-head]')!;
    expect(section.querySelector('h3')!.textContent).toBe('Not tried in a game yet');
    const groups = gameTestGroups(gameTestsFor(project));
    const own = groups.reduce((n, g) => n + g.tests.length, 0);
    expect(section.querySelector('.fc-note')!.textContent).toContain(`Nobody has got round to trying ${own} things this mod does`);
    expect(section.querySelector('.fc-note')!.textContent).toContain('GameTests.txt');
    // One fold per item that needs tests, then the tests every mod shares.
    const folds = Array.from(section.querySelectorAll(':scope > details'));
    expect(folds.map((f) => f.querySelector(':scope > summary')!.textContent)).toEqual([...groups.map((g) => `For ${g.for}: ${g.tests.length} thing${g.tests.length === 1 ? '' : 's'}`), '2 things for any mod']);
    const first = folds[0]!;
    expect(Array.from(first.querySelectorAll('ol > li')).map((x) => x.getAttribute('data-test'))).toEqual(groups[0]!.tests.map((t) => t.id));
    const g119 = section.querySelector('li[data-test=G119]')!;
    expect(g119.textContent).toMatch(/^Start a game with your civilization/);
    expect(g119.querySelector('details > summary')!.textContent).toBe('What should happen');
    expect(g119.querySelector('details p')!.textContent).toBe(groups.flatMap((g) => g.tests).find((t) => t.id === 'G119')!.claim);
    const g35 = section.querySelector('li[data-test=G35]')!;
    expect(g35.textContent).toContain('What is set: European (like England, France, Germany); compare it with America, which it looks like.');
    await unmountAll();
  });
});

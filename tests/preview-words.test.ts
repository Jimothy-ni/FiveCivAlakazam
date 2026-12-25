/**
 * "What this mod does" says every text and picture by the words of its box: each text of
 * every kind and change area, given a value of its own, is quoted right after its own box's words (a change's after
 * the preview's own words for it, `changeTextWords`); a picture is claimed only when the project has it; a text of only
 * spaces is said, counted and warned about; the method catalogue counts a kind's own words in its real texts only.
 * `quoted` has its own cases.
 */

import { describe, expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { quoted } from '../src/core/generate/shared';
import { validateProject } from '../src/core/validate';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { newImprovement, newProject, newResource, newTweak } from '../src/core/factory';
import { areaTexts } from '../src/core/schema/areas';
import { changeTextWords, layoutWords } from '../src/core/schema/editorLayout';
import { TWEAK_TARGETS, tweakTargetInfo } from '../src/core/schema/tweaks';
import type { ModComponent, ModProject, NewKind, TweakTarget } from '../src/core/types';

const NEW = COMPONENT_KINDS.filter((k) => k !== 'tweak') as NewKind[];

function project(c: ModComponent, images: string[] = []): ModProject {
  const p = newProject('Words', 'W', { typePrefix: 'WD' });
  p.components.push(c);
  for (const id of images) p.assets.push({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 });
  return p;
}

const lines = (p: ModProject, c: ModComponent) => generateMod(p).explain.filter((e) => e.componentId === c.id).flatMap((e) => e.details);

describe('every text is quoted after its own box’s words', () => {
  it.each(NEW)('a new %s', (kind) => {
    const c = (COMPONENT_DEFS[kind] as { create: (n?: string) => ModComponent }).create(`Item ${kind}`);
    const want: [string, string][] = [];
    areaTexts(kind, 'new').forEach((t, i) => {
      const value = `Words ${i} of ${t.column}`;
      c.texts[t.column] = value;
      want.push([layoutWords(kind, 'new').texts.get(t.column)!.label, value]);
    });
    // A civilization's leader's name and its ability's name and description are its words too.
    if (kind === 'civilization') {
      const civ = c as Extract<ModComponent, { area: 'civilization' }>;
      civ.ext.leader.name = 'Leader Quill';
      civ.ext.ability.name = 'Ability Inkwell';
      civ.ext.ability.texts = { Description: 'Ability ink words' };
      civ.ext.leader.texts = { Civilopedia: 'Leader page words', Lived: '1869 - 1948 AD' };
      for (const l of layoutWords('civilization', 'new').linked)
        want.push([l.label, l.part !== 'name' ? (civ.ext[l.of].texts[l.part.text] ?? '') : l.of === 'leader' ? 'Leader Quill' : 'Ability Inkwell']);
      expect(want.length).toBe(areaTexts(kind, 'new').length + 5);
    }
    const said = lines(project(c), c).find((l) => l.startsWith('Its words: '));
    if (want.length === 0) return expect(said).toBeUndefined();
    for (const [label, value] of want) expect(said, `${kind} ${label}`).toContain(`${label} “${value}”`);
  });

  it.each(TWEAK_TARGETS.filter((t) => t.target !== 'defines').map((t) => t.target))('a change to a game %s', (area) => {
    const t = newTweak(`Change ${area}`);
    t.area = area as TweakTarget;
    t.row = { existing: tweakTargetInfo(area).groups[0]!.options[0]!.value };
    const texts = areaTexts(area, 'existing');
    texts.forEach((x, i) => (t.texts[x.column] = `Change words ${i}`));
    const said = lines(project(t), t).find((l) => l.startsWith('Changes: '));
    texts.forEach((x, i) => {
      const words = changeTextWords(area, x.column);
      expect(said, `${area} ${x.column}`).toMatch(new RegExp(`(?:: |; )${words}:? “Change words ${i}”`));
    });
    // Explanations of its own, never a box's label lowercased: a belief's help reads "new description".
    if (area === 'historicRanking') {
      expect(generateMod(project(t)).warnings.some(w => w.componentId === t.id && w.code === 'empty-change')).toBe(false);
    }
    if (area === 'belief') expect(said).toContain('new description: “Change words 1”');
  });
});

describe('pictures, spaces and the catalogue', () => {
  it('claims a picture only when the project has it', () => {
    const u = COMPONENT_DEFS.unit.create('Pictured');
    u.assets.icon = 'img-1';
    expect(lines(project(u), u).some((l) => l.startsWith('Its pictures'))).toBe(false);
    expect(lines(project(u, ['img-1']), u)).toContain('Its pictures: Icon.');
    // A resource or improvement says it needs none only while it has none.
    for (const make of [() => newResource('Sweets'), () => newImprovement('Stall')]) {
      const c = make();
      c.assets.icon = 'img-1';
      expect(lines(project(c), c).join(' ')).toMatch(/needs no pictures of its own/);
      expect(lines(project(c, ['img-1']), c).join(' ')).not.toMatch(/needs no pictures of its own/);
    }
  });

  it('a civilization says its words and pictures once (no older duplicate lines)', () => {
    const civ = COMPONENT_DEFS.civilization.create('Zed');
    civ.texts = { Description: 'The Zed Realm', Adjective: 'Zedish', DawnOfManQuote: 'Hail [NEWLINE] one' };
    civ.assets.icon = 'img-c';
    const all = lines(project(civ, ['img-c']), civ);
    expect(all.filter((l) => l.includes('Zedish'))).toHaveLength(1);
    expect(all.filter((l) => l.includes('Hail'))).toEqual(['Its words: Adjective “Zedish”; Full name “The Zed Realm”; Dawn of Man speech “Hail one”; Leader name “New Leader”.']);
    expect(all).toContain('Your icon is resized for every place the game shows it.');
    expect(all.join(' ')).not.toContain('Made from its name');
    const blank = COMPONENT_DEFS.civilization.create('Yon');
    expect(lines(project(blank), blank)).toContain('Made from its name: full name Yon Empire; adjective Yon.');
  });

  it('a building quotes its wonder quote once', () => {
    const b = COMPONENT_DEFS.building.create('Spire');
    b.texts.Quote = 'High above';
    const all = lines(project(b), b);
    expect(all.join(' ')).not.toContain('Has its own wonder quote');
    expect(all.filter((l) => l.includes('High above'))).toHaveLength(1);
  });

  it('a text of only spaces is written, said, counted and warned about', () => {
    const u = COMPONENT_DEFS.unit.create('Spacey');
    u.texts.Strategy = '   ';
    const p = project(u);
    expect(lines(p, u)).toContain('Its words: Strategy text (only spaces).');
    expect(componentMethodsUsed(u).find((m) => m.id === 'words.unit')?.rows).toBe(1);
    const issue = validateProject(p).find((i) => i.componentId === u.id && i.field === 'texts.Strategy');
    expect(issue?.message).toContain('only spaces, so the game will show nothing there');
    // A change's is not written: said so, and not in its summary.
    const t = newTweak('Spaces');
    t.area = 'unit';
    t.row = { existing: 'UNIT_WARRIOR' };
    t.texts = { Description: '  ' };
    const q = project(t);
    expect(lines(q, t).join(' ')).not.toContain('renamed to');
    expect(validateProject(q).find((i) => i.componentId === t.id && i.field === 'texts.Description')?.message).toContain('so it is not written and the game keeps its own');
  });

  it('the catalogue counts a kind’s own words in its real texts only, never its name or stray words', () => {
    const p = COMPONENT_DEFS.promotion.create('Promo');
    expect(componentMethodsUsed(p).find((m) => m.id === 'words.promotion')).toBeUndefined();
    // A promotion has no Civilopedia or Strategy column: words for them are stray, not written, not counted.
    p.texts = { Civilopedia: 'x', Strategy: 'y', Help: 'Helps' };
    expect(componentMethodsUsed(p).find((m) => m.id === 'words.promotion')?.rows).toBe(1);
  });
});

describe('quoted', () => {
  it('leaves out the game’s markup and says when only markup or spaces are left', () => {
    expect(quoted('+3 [ICON_CULTURE] Culture[NEWLINE]now')).toBe('“+3 Culture now”');
    expect(quoted('[COLOR:255:0:0:255]Red[ENDCOLOR] {TXT_KEY_FOO_BAR} words')).toBe('“Red words”');
    expect(quoted('[NEWLINE][ICON_CULTURE]')).toBe('(game markup only)');
    expect(quoted('   ')).toBe('(only spaces)');
    expect(quoted('TXT_KEY_CIV5_ROME_TEXT_1')).toBe('(a text of the game)');
  });

  it('shortens long words between characters, never inside an emoji', () => {
    const long = `${'a'.repeat(58)}😀😀😀`;
    const q = quoted(long);
    expect(q).toBe(`“${'a'.repeat(58)}😀…”`);
    expect(q.includes('�')).toBe(false);
    expect(quoted('x'.repeat(60))).toBe(`“${'x'.repeat(60)}”`);
  });
});

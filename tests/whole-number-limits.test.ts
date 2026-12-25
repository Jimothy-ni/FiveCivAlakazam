/**
 * Every place a whole number is typed takes only what the game's database keeps as one: no hexadecimal (SQLite keeps
 * '0x10' as words) and nothing past 32 bits.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject, newTweak } from '../src/core/factory';
import type { ModComponent } from '../src/core/types';
import { validateProject } from '../src/core/validate';

const errorsOf = (c: ModComponent) => {
  const p = newProject('Limits', 'D');
  p.components.push(c);
  return validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message).join('\n');
};

const PLACES: [string, (value: string | number) => ModComponent][] = [
  ['a unique ability', (value) => {
    const c = newCivilization('Testers');
    c.ext.ability.columns = { WonderProductionModifier: value };
    return c;
  }],
  ['a list row', (value) => {
    const c = newBuilding('Tower');
    c.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: value }] } };
    return c;
  }],
  ['a global rule', (value) => {
    const c = newTweak('Rules');
    c.area = 'defines';
    c.columns = { START_YEAR: value };
    return c;
  }],
];

describe('whole numbers the game can keep', () => {
  it.each(PLACES)('%s', (_, make) => {
    for (const big of [2147483648, '2147483648', -2147483649]) expect(errorsOf(make(big)), String(big)).toMatch(/than the game can keep in a whole number \(2,147,483,647 at most/);
    expect(errorsOf(make('0x10'))).toMatch(/takes a whole number|must be a number|takes a number/);
    for (const fine of [2147483647, -2147483648]) expect(errorsOf(make(fine)), String(fine)).not.toMatch(/whole number/);
  });
});

describe('an improvement\u2019s own fields, which only take numbers', () => {
  const FIELDS: [string, (value: number) => ModComponent][] = [
    ['build cost', (value) => { const c = newImprovement('Fort'); c.ext.buildGoldCost = value; return c; }],
    ['build cost per improvement', (value) => { const c = newImprovement('Fort'); c.ext.buildGoldPerImprovement = value; return c; }],
    ['build time', (value) => { const c = newImprovement('Fort'); c.ext.buildTime = value; return c; }],
    ['build key priority', (value) => { const c = newImprovement('Fort'); c.ext.buildKeys = { HotKeyPriority: value }; return c; }],
    ['yield on a resource', (value) => { const c = newImprovement('Fort'); c.ext.resourceYields = [{ resourceType: 'RESOURCE_IRON', yieldType: 'YIELD_GOLD', amount: value }]; return c; }],
  ];
  it.each(FIELDS)('%s', (_, make) => {
    for (const big of [2147483648, 5_000_000_000]) expect(errorsOf(make(big)), String(big)).toMatch(/more than the game can keep in a whole number \(2,147,483,647 at most/);
    expect(errorsOf(make(2147483647))).not.toMatch(/than the game can keep/);
  });
});

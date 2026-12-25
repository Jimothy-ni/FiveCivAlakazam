import { expect, it } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';

const about = (teaser: string, description: string, empty = false) => {
  const p = newProject('My first mod', 'me', { typePrefix: 'M' });
  if (!empty) p.components.push(newUnit('Knight Errant'));
  Object.assign(p.properties, { teaser, description });
  return validateProject(p).filter((i) => i.componentId === null && (i.field === 'teaser' || i.field === 'description'));
};

it('a new mod claims nothing about itself', () => {
  expect(newProject('My first mod', 'me').properties).toMatchObject({ teaser: '', description: '' });
});

it('a mod that says nothing about itself is told once, at the first empty box', () => {
  expect(about('', '')).toEqual([expect.objectContaining({ severity: 'warning', todo: true, field: 'teaser', message: expect.stringContaining('no summary or description') as string })]);
  expect(about('A knight.', ' ')).toEqual([expect.objectContaining({ field: 'description' })]);
  expect(about('', 'Adds a knight.')).toEqual([expect.objectContaining({ field: 'teaser', message: expect.stringContaining('no one-line summary') as string })]);
  expect(about('A knight.', 'Adds a knight.')).toEqual([]);
});

it('the words an older project was created with do not count, and an empty mod is not asked', () => {
  const old = 'My first mod — created with FiveCivAlakazam.';
  expect(about(old, old)).toHaveLength(1);
  expect(about('', '', true)).toEqual([]);
});

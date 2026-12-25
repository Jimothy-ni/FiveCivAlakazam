/**
 * The examples 5CAM offers under "Start from an example": finished mods to look at, change and learn from, each
 * with its own pictures. `examples/<slug>/project.5cam.json` is written from these builders, and
 * tests/examples.test.ts builds, validates and exports every one, so neither can fall behind the app.
 */

import { type ExampleParts, type ExampleProject, partsOf } from './exampleTools';
import { candyCanes } from './exampleCandyCanes';
import { northPole } from './exampleNorthPole';

export const EXAMPLE_PROJECTS: ExampleProject[] = [northPole, candyCanes];

/** The parts of a shipped example, or undefined for a slug that names none. */
export function exampleParts(slug: string): ExampleParts | undefined {
  const found = EXAMPLE_PROJECTS.find((e) => e.slug === slug);
  return found && partsOf(found);
}

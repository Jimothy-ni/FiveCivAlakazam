/**
 * The problem walk (support/issueWalk.ts) generates and validates each project itself, which is quicker than the whole
 * analysis the app runs. Here: what it finds is what the app shows, for every project it starts from and a sample of
 * their variants.
 */

import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../src/core/analyze';
import { validateProject } from '../src/core/validate';
import type { ModProject } from '../src/core/types';
import { issuesOf, sourceProjects, variants } from './support/issueWalk';

/** What the app shows: the analysis, or validation alone when it fails, or no problems when that fails too (renderer/src/analysis.tsx). */
function shown(project: ModProject) {
  try {
    return analyzeProject(project).allIssues;
  } catch {
    try {
      return validateProject(project);
    } catch {
      return [];
    }
  }
}

describe('the problem walk', () => {
  it('finds the problems the app shows', () => {
    let found = 0;
    for (const { name, project } of sourceProjects()) {
      const issues = issuesOf(project);
      expect(issues, name).toEqual(shown(project));
      found += issues.length;
    }
    let at = 0;
    for (const variant of variants()) {
      if (at++ % 200 !== 0) continue;
      const issues = issuesOf(variant.project);
      expect(issues, variant.label).toEqual(shown(variant.project));
      found += issues.length;
    }
    expect(found).toBeGreaterThan(100);
  }, 300_000);
});

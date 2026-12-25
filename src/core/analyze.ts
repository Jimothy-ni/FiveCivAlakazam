/**
 * One pure pass over a project that produces everything the UI needs from a
 * single, internally-consistent snapshot: the generated files, the validation
 * issues, the generator warnings, the per-component preview groups, and the
 * health roll-up. Before this, the preview pane generated, validated, grouped,
 * and computed health through separate calls (validating more than once), which
 * both repeated work and let the pieces disagree.
 *
 * `analyzeProject` orchestrates the existing pure helpers — it does not replace
 * them — and never caches or mutates global state, so it stays unit-testable
 * without the renderer. Generation may throw on a malformed model; callers that
 * render live (the preview) catch it.
 */

import type { ModProject, ValidationIssue } from './types';
import { generateMod, type GeneratedMod } from './generate';
import { validateProjectWithNeeds, hasErrors } from './validate';
import type { PackageNeed } from './schema/packages';
import { groupGeneration, type PreviewGroups } from './preview';
import { projectHealth, type ProjectHealth } from './health';

export interface ProjectAnalysis {
  generated: GeneratedMod;
  /** Issues from validateProject; any error blocks export. */
  validationIssues: ValidationIssue[];
  /** Warnings emitted during generation (floating techs, appended eras, …). */
  generatorWarnings: ValidationIssue[];
  /** validationIssues followed by generatorWarnings — one combined display list. */
  allIssues: ValidationIssue[];
  /** True when a validation error blocks export. */
  hasErrors: boolean;
  /** Per-component preview groups plus shared files. */
  groups: PreviewGroups;
  /** Health roll-up: counts, database types, methods used, export readiness. */
  health: ProjectHealth;
  /** The expansions and packs the mod's parts need, each with its reasons, from the same validation pass. */
  packageNeeds: PackageNeed[];
}

export function analyzeProject(project: ModProject): ProjectAnalysis {
  const generated = generateMod(project);
  // Validation reuses this generation (its output-collision check needs it), so
  // each edit generates the mod once, not twice.
  const { issues: validationIssues, needs: packageNeeds } = validateProjectWithNeeds(project, generated);
  const generatorWarnings = generated.warnings;
  return {
    generated,
    validationIssues,
    generatorWarnings,
    allIssues: [...validationIssues, ...generatorWarnings],
    hasErrors: hasErrors(validationIssues),
    groups: groupGeneration(project, generated),
    // Reuse the single validation pass instead of validating a second time.
    health: projectHealth(project, generatorWarnings, validationIssues, packageNeeds, generated.writtenTexts ?? []),
    packageNeeds,
  };
}

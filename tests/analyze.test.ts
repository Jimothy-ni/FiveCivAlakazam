import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../src/core/analyze';
import { generateMod } from '../src/core/generate';
import { validateProject, hasErrors } from '../src/core/validate';
import { groupGeneration } from '../src/core/preview';
import { projectHealth } from '../src/core/health';
import { newProject, newUnit } from '../src/core/factory';
import { sampleProject } from './support/sampleProject';

describe('analyzeProject', () => {
  it('matches the individual pure helpers it orchestrates', () => {
    const { project } = sampleProject();
    const a = analyzeProject(project);

    const generated = generateMod(project);
    const issues = validateProject(project);

    expect(a.generated).toEqual(generated);
    expect(a.validationIssues).toEqual(issues);
    expect(a.generatorWarnings).toEqual(generated.warnings);
    expect(a.allIssues).toEqual([...issues, ...generated.warnings]);
    expect(a.hasErrors).toBe(hasErrors(issues));
    expect(a.groups).toEqual(groupGeneration(project, generated));
    expect(a.health).toEqual(projectHealth(project, generated.warnings, issues));
  });

  it('reports export-blocking errors', () => {
    const project = newProject('Mod', 'A');
    const unit = newUnit('Lonely');
    unit.ext.availability = { mode: 'unique', civilizationComponentId: null }; // error: no civ
    project.components.push(unit);

    const a = analyzeProject(project);
    expect(a.hasErrors).toBe(true);
    expect(a.health.exportReady).toBe(false);
  });

  it('surfaces an empty project as clean and export-ready', () => {
    const a = analyzeProject(newProject('Empty', 'A'));
    expect(a.hasErrors).toBe(false);
    expect(a.health.exportReady).toBe(true);
    expect(a.groups.components).toEqual([]);
  });
});

import type { Dispatch } from 'react';
import type { ValidationIssue } from '../../core/types';
import { focusEditorHeading } from './analysis';
import { issueField, requestGoTo } from './editors/shared/widgets';
import type { Action } from './state';

/**
 * Opens what a problem is about: the item, Mod properties, or for one about a file under Maps and media that file's row,
 * and goes to the box it names. Focus is on the page's heading when it names none, or none that is drawn.
 */
export function openIssue(dispatch: Dispatch<Action>, issue: ValidationIssue | undefined): void {
  const selection = issue?.componentId ?? 'properties';
  dispatch({ type: 'select', selection: issue?.page ?? selection });
  if (issue?.page && issue.field) return requestGoTo(issue.field);
  focusEditorHeading();
  const field = issue && issueField(issue);
  if (field) requestGoTo(field, selection);
}

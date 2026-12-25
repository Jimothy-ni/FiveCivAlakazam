import type { planPack } from '../../src/core/packPlan';

/** What planning the files under Maps and media says, by severity. */
const said = (severity: 'error' | 'warning') => (plan: ReturnType<typeof planPack>): string[] => plan.issues.filter((i) => i.severity === severity).map((i) => i.message);
export const packErrors = said('error');
export const packWarnings = said('warning');

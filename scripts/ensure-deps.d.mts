export function installCommand(dir: string): string;
export function nodeIsAtLeast(have: string, least: string): boolean;
export function dependenciesInstalled(dir: string): boolean;
export function lockfileProblem(dir: string): string | null;

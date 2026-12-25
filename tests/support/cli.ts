import { execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Capture the real CLI output even on hosts that disallow Node's synchronous stdin pipe. */
export function cliOutput(args: string[], env = process.env): string {
  const dir = mkdtempSync(join(tmpdir(), '5cam-cli-'));
  const file = join(dir, 'stdout');
  try {
    const fd = openSync(file, 'w');
    try {
      execFileSync(process.execPath, args, { env, stdio: ['ignore', fd, 'pipe'] });
    } finally {
      closeSync(fd);
    }
    return readFileSync(file, 'utf8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

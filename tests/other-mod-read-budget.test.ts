/**
 * Reading another mod's database files has a total budget (OTHER_MOD_TOTAL_LIMIT). A file too large
 * to use is still read up to its limit, so those bytes count against the budget too: several oversized files must not
 * read past the stated total.
 */

import { describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { learnModAt, OTHER_MOD_FILE_LIMIT, OTHER_MOD_TOTAL_LIMIT } from '../src/main/otherModFiles';

function modinfo(files: string[]): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<Mod id="f1f1f1f1-2222-4333-8444-555555555556" version="1">
  <Properties><Name>Budget</Name></Properties>
  <Files>${files.map((f) => `<File md5="00000000000000000000000000000000" import="0">${f}</File>`).join('')}</Files>
  <Actions><OnModActivated>${files.map((f) => `<UpdateDatabase>${f}</UpdateDatabase>`).join('')}</OnModActivated></Actions>
</Mod>`;
}

describe('the total read budget counts every byte read', () => {
  it('stops reading once oversized files have used the budget', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-m17-'));
    try {
      const names = Array.from({ length: 12 }, (_, i) => `SQL/Big${i}.sql`);
      const file = join(dir, 'Budget.modinfo');
      await writeFile(file, modinfo(names));
      let read = 0;
      // Every file is larger than the per-file limit: the reader gives back as much as it was allowed.
      const fakeRead = async (_root: string, _path: string, limit: number) => {
        read += limit;
        return Buffer.alloc(limit);
      };
      const learned = await learnModAt(file, fakeRead);
      // One read may go one byte past the remaining budget (that is how a too-large file is noticed); no more.
      expect(read).toBeLessThanOrEqual(OTHER_MOD_TOTAL_LIMIT + 1);
      expect(read).toBeGreaterThan(OTHER_MOD_FILE_LIMIT);
      // None of them was usable, so none is guessed at.
      expect(learned.learned.columns).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('still reads files that fit, and charges them', async () => {
    const dir = await mkdtemp(join(tmpdir(), '5cam-m17-'));
    try {
      const file = join(dir, 'Budget.modinfo');
      await writeFile(file, modinfo(['A.sql', 'B.sql']));
      const asked: number[] = [];
      const fakeRead = async (_root: string, path: string, limit: number) => {
        asked.push(limit);
        return Buffer.from(path === 'A.sql' ? 'ALTER TABLE Units ADD COLUMN Budgeted INTEGER DEFAULT 1;' : '');
      };
      const learned = await learnModAt(file, fakeRead);
      expect(learned.learned.columns.map((c) => c.column)).toEqual(['Budgeted']);
      expect(asked).toHaveLength(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

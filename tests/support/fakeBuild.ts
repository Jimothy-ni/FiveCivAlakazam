/**
 * A small build result shaped like a real export (write.ts tells its own exports by them): a database file, a
 * .modinfo with the mod's id and each file's md5, and the audit file listing the files.
 */

import { createHash } from 'node:crypto';
import type { BuildResult } from '../../src/core/build';

export const FAKE_MOD_ID = 'a1b2c3d4-0000-4000-8000-000000000001';

const md5 = (s: string) => createHash('md5').update(s).digest('hex').toUpperCase();

export function fakeBuildResult(folderName: string, body: string, modId = FAKE_MOD_ID): BuildResult {
  const modinfoFileName = `${folderName}.modinfo`;
  const modinfo = `<?xml version="1.0" encoding="utf-8"?>\n<Mod id="${modId}" version="1">\n\t<Properties><Name>${folderName}</Name></Properties>\n\t<Files>\n\t\t<File md5="${md5(body)}" import="0">SQL/A.sql</File>\n\t</Files>\n</Mod>\n`;
  const manifest: BuildResult['manifest'] = {
    mod: { name: folderName, version: 1 },
    components: [],
    databaseTypesCreated: [],
    methodsUsed: [],
    cloneCoverage: [],
    files: [
      { path: 'SQL/A.sql', format: 'sql', updateDatabase: true },
      { path: modinfoFileName, format: 'modinfo', updateDatabase: false },
    ],
    loadOrderNote: '',
    warnings: [],
  };
  return {
    files: [
      { path: 'SQL/A.sql', content: body, importIntoVFS: false, updateDatabase: true },
      { path: modinfoFileName, content: modinfo, importIntoVFS: false, updateDatabase: false },
      { path: 'FiveCivAlakazam.audit.json', content: JSON.stringify(manifest), importIntoVFS: false, updateDatabase: false },
    ],
    folderName,
    modinfoFileName,
    warnings: [],
    explain: [],
    manifest,
  };
}

/**
 * The audit file's record of what an export wrote (Node-only: it hashes). The audit lists the md5 of every file of the
 * mod folder, those the .modinfo cannot list among them (itself, the game test checklist), and `auditMd5`, its own: the
 * md5 of its text with that value left empty, as no file can hold its own hash. write.ts reads them to tell an export
 * as it was written from one a person has worked on since.
 */

import { createHash } from 'node:crypto';
import type { BuildManifest } from './manifest';

/** The md5 of a text (as UTF-8, the way it is written) or of bytes, in the capitals a .modinfo uses. */
export function md5Hex(content: string | Uint8Array): string {
  return createHash('md5').update(content).digest('hex').toUpperCase();
}

/** The place of the audit's own md5 in its text. A quote inside any of its words is written `\"`, so only the key matches. */
const OWN_MD5 = /"auditMd5": ?"([^"]*)"/;

/** The manifest with its own md5, and the text of the audit file. */
export function sealAudit(manifest: BuildManifest): { manifest: BuildManifest; text: string } {
  const textOf = (auditMd5: string) => JSON.stringify({ ...manifest, auditMd5 }, null, 2);
  const auditMd5 = md5Hex(textOf(''));
  return { manifest: { ...manifest, auditMd5 }, text: textOf(auditMd5) };
}

/** What an audit file says of the export it lies in. */
interface AuditRecord {
  /** Every file it lists, with its md5 (none in an export of 5CAM 0.5.0 or earlier). */
  files: { path: string; md5?: string }[];
  /** Whether it is as it was written; undefined for one that does not hold its own md5 (5CAM 0.5.0 and earlier). */
  intact: boolean | undefined;
}

/** Reads an audit file's text, or undefined when it is no audit file. */
export function readAudit(text: string): AuditRecord | undefined {
  let listed: unknown;
  try {
    listed = (JSON.parse(text) as { files?: unknown } | null)?.files;
  } catch {
    return undefined;
  }
  if (!Array.isArray(listed)) return undefined;
  const files = listed.map((f: { path?: unknown; md5?: unknown } | null) => ({
    path: typeof f?.path === 'string' ? f.path : '',
    ...(typeof f?.md5 === 'string' ? { md5: f.md5.toUpperCase() } : {}),
  }));
  const own = OWN_MD5.exec(text)?.[1];
  if (own !== undefined) return { files, intact: md5Hex(text.replace(OWN_MD5, (m) => m.replace(own, ''))) === own };
  // Hashes of its files without its own: someone took it out.
  return { files, intact: files.some((f) => f.md5) ? false : undefined };
}

import { describe, expect, it } from 'vitest';
import { failureKind } from '../src/core/failureKind';

const at = (code: string, platform: string, syscall?: string) => failureKind(Object.assign(new Error(code), { code, ...(syscall ? { syscall } : {}) }), platform);

describe('why a write was refused, from the system’s own error', () => {
  it('a held file and a read-only disk read the same everywhere', () => {
    for (const platform of ['linux', 'win32']) {
      expect(at('EBUSY', platform, 'rename')).toBe('held');
      expect(at('EROFS', platform, 'mkdir')).toBe('refused');
      expect(at('ENOSPC', platform, 'open')).toBeUndefined();
    }
  });

  it('EACCES and EPERM are a permission on Linux; on Windows a move may also be of a held folder', () => {
    for (const code of ['EACCES', 'EPERM']) {
      expect(at(code, 'linux', 'rename')).toBe('refused');
      expect(at(code, 'linux', 'mkdir')).toBe('refused');
      expect(at(code, 'win32', 'mkdir')).toBe('refused');
      expect(at(code, 'win32', 'open')).toBe('refused');
      expect(at(code, 'win32', 'rename')).toBe('either');
      expect(at(code, 'win32')).toBe('either');
    }
  });
});

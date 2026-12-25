/**
 * One rule for every failure the app reports (an export, a save, an opened project, an import): a message written for a
 * person is what the person sees, and only the system's own error text is folded away under "Technical details".
 *
 * An error crosses from the main process as its message alone, so the message itself carries both: the sentences for the
 * person and, after {@link SYSTEM_SAID}, the system's words. A message with no such part is one or the other as a whole.
 * Browser-safe: the main process writes these messages, the window reads them.
 */

/** Starts the system's own words in a message that also has words for the person. */
export const SYSTEM_SAID = '\nThe system said: ';

/** Begins what closing says of an export that failed meanwhile. */
export const NOT_EXPORTED = 'Your mod was not exported.';

/** What the window or the project would close without, all of it: its words, and whether an export is in it, so the question is not only about a file. */
export interface FailedMeanwhile {
  words: string;
  exported: boolean;
  /** Nothing failed: something is open in an editor of its own and not used yet. */
  unused?: boolean;
}
/** Whether what the window sent is one. */
export const isFailedMeanwhile = (v: unknown): v is FailedMeanwhile => !!v && typeof v === 'object' && typeof (v as FailedMeanwhile).words === 'string' && !!(v as FailedMeanwhile).words && typeof (v as FailedMeanwhile).exported === 'boolean';

/** A failure's two parts: what to show, and what to fold away. */
export interface FailureWords {
  /** Sentences written for a person, or null when there are none. */
  said: string | null;
  /** The system's own words, or null when the sentences say everything. */
  technical: string | null;
}

/** A message for a person, with the system's reason kept apart. */
export function withSystemWords(said: string, cause: unknown): string {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return reason ? `${said}${SYSTEM_SAID}${reason}` : said;
}

/** Adds a sentence for the person to a message, before the system's words. */
export function addSentence(message: string, sentence: string): string {
  const at = message.indexOf(SYSTEM_SAID);
  return at < 0 ? message + sentence : message.slice(0, at) + sentence + message.slice(at);
}

/** Every error code Node gives for a failure of the system. A closed list: an item named "EPIC: Unit" is no error. */
export const SYSTEM_CODES = (
  'E2BIG EACCES EADDRINUSE EADDRNOTAVAIL EAFNOSUPPORT EAGAIN EALREADY EBADF EBUSY ECANCELED ECHARSET ECONNABORTED ' +
  'ECONNREFUSED ECONNRESET EDESTADDRREQ EDQUOT EEXIST EFAULT EFBIG EFTYPE EHOSTDOWN EHOSTUNREACH EILSEQ EINTR EINVAL EIO ' +
  'EISCONN EISDIR ELOOP EMFILE EMLINK EMSGSIZE ENAMETOOLONG ENETDOWN ENETUNREACH ENFILE ENOBUFS ENODATA ENODEV ENOENT ' +
  'ENOEXEC ENOMEM ENONET ENOPROTOOPT ENOSPC ENOSYS ENOTCONN ENOTDIR ENOTEMPTY ENOTSOCK ENOTSUP ENOTTY ENXIO EOF ' +
  'EOVERFLOW EPERM EPIPE EPROTO EPROTONOSUPPORT EPROTOTYPE ERANGE EREMOTEIO EROFS ESHUTDOWN ESOCKTNOSUPPORT ESPIPE ESRCH ' +
  'ESTALE ETIMEDOUT ETXTBSY EUNATCH EXDEV'
).split(' ');

/** How the system's own errors begin or read: "ENOENT: no such file…", "TypeError: …", "x is not a function". */
const SYSTEMS_OWN = new RegExp(`^\\w*Error:|\\b(?:${SYSTEM_CODES.join('|')}): |\\bERR_[A-Z]|is not a function|Cannot read propert`);

/** Whether a text is whole sentences, as every message this app writes for a person is and the system's own are not. */
function isSentences(text: string): boolean {
  return /^["“'‘(]?[\p{Lu}\d]|^["“]/u.test(text) && /[.!?][)”"]?$/.test(text) && !SYSTEMS_OWN.test(text);
}

/** Splits what an error says into what to show and what to fold away. */
export function failureWords(error: unknown): FailureWords {
  const text = (error instanceof Error ? error.message : String(error)).trim();
  const at = text.indexOf(SYSTEM_SAID);
  if (at >= 0) return { said: text.slice(0, at).trim() || null, technical: text.slice(at + SYSTEM_SAID.length).trim() || null };
  return isSentences(text) ? { said: text, technical: null } : { said: null, technical: text || null };
}

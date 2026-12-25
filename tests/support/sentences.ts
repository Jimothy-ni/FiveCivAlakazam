/** "St." of St. Peter's and the like end no sentence. */
const ABBREVIATED = /(?:\b(?:St|Mt|Dr|vs|No|ca|approx|incl)|\be\.g|\bi\.e|\bc)\.$/;
const open = (s: string, a: string, b: string) => s.split(a).length > s.split(b).length;

/** A text in its sentences: one ends before a space and a capital, a digit or an opening quote, never inside brackets or quotes. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of text.matchAll(/[.!?][”’)"]?\s+(?=[A-Z0-9“+\-"])/g)) {
    const end = m.index + m[0].trimEnd().length;
    const s = text.slice(from, end);
    if (ABBREVIATED.test(s) || open(s, '(', ')') || open(s, '“', '”')) continue;
    out.push(s.trim());
    from = end;
  }
  const last = text.slice(from).trim();
  if (last) out.push(last);
  return out;
}

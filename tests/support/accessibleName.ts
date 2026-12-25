/**
 * A control's accessible name, computed the way a browser does for the cases
 * the app uses (accname 1.2, simplified): aria-labelledby, then aria-label,
 * then the <label> that holds or names it (its text, less the control's own),
 * then title, then a box's placeholder. A button's own text counts. jsdom has
 * no accessibility tree, so the walk of every editor uses this.
 */

function textOf(el: Element, skip: Element | null): string {
  let out = '';
  for (const node of Array.from(el.childNodes)) {
    if (node === skip) continue;
    if (node.nodeType === 3) out += node.textContent ?? '';
    else if (node.nodeType === 1) {
      const e = node as Element;
      if (e.getAttribute('aria-hidden') === 'true' || e.hasAttribute('hidden')) continue;
      // A nested control adds its value, not its own label (accname step 2C/2E, simplified).
      if (e.matches('input, select, textarea')) {
        if (e === skip) continue;
        continue;
      }
      out += ' ' + textOf(e, skip) + ' ';
    }
  }
  return out;
}

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();

export function accessibleName(el: Element): string {
  const doc = el.ownerDocument;
  const ids = el.getAttribute('aria-labelledby');
  if (ids) {
    const parts = ids
      .split(/\s+/)
      .map((id) => doc.getElementById(id))
      .filter((x): x is HTMLElement => !!x)
      .map((x) => tidy(textOf(x, el)));
    const joined = tidy(parts.join(' '));
    if (joined) return joined;
  }
  const label = el.getAttribute('aria-label');
  if (label && label.trim()) return tidy(label);
  if (el.matches('input, select, textarea')) {
    const id = el.getAttribute('id');
    const byFor = id ? doc.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
    const holder = byFor ?? el.closest('label');
    if (holder) {
      const t = tidy(textOf(holder, el));
      if (t) return t;
    }
  }
  if (el.matches('button, [role=button], [role=tab], summary, a')) {
    const t = tidy(textOf(el, null));
    if (t) return t;
  }
  const title = el.getAttribute('title');
  if (title && title.trim()) return tidy(title);
  const placeholder = el.getAttribute('placeholder');
  if (placeholder && placeholder.trim()) return tidy(placeholder);
  return '';
}

/** Why `name` is not a real name for a control, or undefined when it is one. */
export function badName(name: string): string | undefined {
  if (!name) return 'no name';
  if (name === 'on') return 'named "on"';
  if (/^Keep \(/.test(name)) return 'named only by its placeholder';
  if (/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(name)) return 'named by a raw game Type';
  return undefined;
}

/** Every control of `root` a user can reach, with a bad name, as "<why>: <outer HTML start>". */
export function badlyNamedControls(root: Element): string[] {
  const out: string[] = [];
  const controls = root.querySelectorAll<HTMLElement>('input:not([type=hidden]), select, textarea, button, [role=switch], [role=combobox], [role=tab]');
  for (const el of Array.from(controls)) {
    if (el.closest('[hidden], [aria-hidden="true"]')) continue;
    const why = badName(accessibleName(el));
    if (why) out.push(`${why}: ${el.outerHTML.slice(0, 120)}`);
  }
  // A radio or tick box whose value is a raw Type (as the resource kinds were
  // announced as RESOURCECLASS_BONUS). The name above came from its <label>, as a browser computes it, but
  // some screen readers and accessibility-tree readers give an input's value instead, so the value must be
  // words too. The walk missed them because it only ever computed the name.
  for (const el of Array.from(root.querySelectorAll<HTMLInputElement>('input[type=radio], input[type=checkbox]'))) {
    if (el.closest('[hidden], [aria-hidden="true"]')) continue;
    const value = el.getAttribute('value') ?? '';
    if (/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(value)) out.push(`value is a raw game Type: ${el.outerHTML.slice(0, 120)}`);
    // Any other code of a radio ("instant"): its value is the start of its words.
    else if (value && !accessibleName(el).startsWith(value)) out.push(`value is not its words: ${el.outerHTML.slice(0, 120)}`);
  }
  // A visible choice shown as a raw Type (an era's id in its list).
  for (const o of Array.from(root.querySelectorAll('option'))) {
    const t = tidy(o.textContent ?? '');
    if (/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(t)) out.push(`option shows a raw game Type: ${t}`);
  }
  return out;
}

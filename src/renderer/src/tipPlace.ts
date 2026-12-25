/**
 * Where an open tip goes when its first place is taken. A tip stands beside its word, an inner one beside the tip
 * around it; the style puts it below. Near the edge of the window, or deep in, that place may be past the edge or over
 * the box the hint is about or a tip opened before. This tries the other sides, then the same sides moved just past
 * what is in the way (above the box, when its hint stands at the window's bottom edge), and takes the nearest that is
 * inside the window and covers nothing; with none free, the one that covers least, never the box and never past the
 * window's edge if it can help it.
 */

/** Sides to try, as `position-area` around the tip's anchor. */
const SIDES = ['bottom span-right', 'bottom span-left', 'right span-bottom', 'left span-bottom', 'top span-right', 'top span-left', 'right span-top', 'left span-top'] as const;
type Side = (typeof SIDES)[number];
/** The room left between a tip and its anchor (terms.css gives every tip this margin). */
const GAP = 4;
/** The least room between a tip and the window's edge: on it, a tip looks cut off. */
const EDGE = 8;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const over = (a: Box, b: Box) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** How bad a place is: 0 for a free one. A covered box and a cut-off tip weigh more than any covered tip; one hard on the window's edge about as much as a covered tip. */
export function cost(at: Box, taken: readonly Box[], clear: readonly Box[], window: { width: number; height: number }): number {
  const past = (room: number) => Math.max(0, room - at.left) + Math.max(0, room - at.top) + Math.max(0, at.right - window.width + room) + Math.max(0, at.bottom - window.height + room);
  const cut = past(0);
  return taken.reduce((sum, t) => sum + over(at, t), 0) + (clear.some((c) => over(at, c) > 0) ? 1e7 : 0) + (cut > 0.5 ? 1e6 * (1 + cut) : past(EDGE) > 0.5 ? 1e5 : 0);
}

/** The tip around a tip, and around that, out to the one whose word stands on the page. */
export function outermost(tip: HTMLElement): HTMLElement {
  let outer = tip;
  for (let t = tip.parentElement?.closest<HTMLElement>('.rj-tip'); t; t = t.parentElement?.closest<HTMLElement>('.rj-tip')) outer = t;
  return outer;
}

/** What a tip must not lie over: the box its word is about (the one its hint stands under, or for a note before some boxes the first after it), and an open list of choices. */
function keepClear(tip: HTMLElement): Element[] {
  const outer = outermost(tip);
  const field = outer.closest('.rj-field');
  const seen = (e: Element) => !e.closest('.rj-tip') && e.getClientRects().length > 0;
  const boxes = [...(field?.querySelectorAll('input, select, textarea') ?? [])].filter(seen);
  const under = !!field && outer.closest('.rj-note')?.parentElement === field;
  const inName = !!field && !!wordOf(outer)?.closest('.rj-name');
  const box = under || inName ? boxes[0] : boxes.find((e) => outer.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
  return [...(box ? [box] : []), ...[...document.querySelectorAll('.fc-picker-list')].filter(seen)];
}

/** Where a tip of this size lies on that side of an anchor. Worked out, not tried: moving a tip about to measure it costs a layout a time, and Chromium misplaces one whose anchor changes back and forth. */
export function placeOn(side: Side, anchor: Box, size: { width: number; height: number }): Box {
  const [where, along] = side.split(' ') as ['bottom' | 'top' | 'left' | 'right', 'span-right' | 'span-left' | 'span-bottom' | 'span-top'];
  const beside = where === 'left' || where === 'right';
  const left = beside
    ? where === 'right' ? anchor.right + GAP : anchor.left - GAP - size.width
    : along === 'span-right' ? anchor.left + GAP : anchor.right - GAP - size.width;
  const top = beside
    ? along === 'span-bottom' ? anchor.top + GAP : anchor.bottom - GAP - size.height
    : where === 'bottom' ? anchor.bottom + GAP : anchor.top - GAP - size.height;
  return { left, top, right: left + size.width, bottom: top + size.height };
}

/** How far a place is from its anchor. */
const apart = (b: Box, anchor: Box) => Math.max(0, b.left - anchor.right, anchor.left - b.right) + Math.max(0, b.top - anchor.bottom, anchor.top - b.bottom);

/**
 * The places around an anchor, the best first: its eight sides; above and below pushed sideways and beside it pushed up
 * or down, so that a wide or a tall tip ends inside the window; then the nearest places just past something in the way.
 */
export function placesAround(anchor: Box, size: { width: number; height: number }, inTheWay: readonly Box[], window: { width: number; height: number }): Box[] {
  const by = (b: Box, dx: number, dy: number): Box => ({ left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy });
  const pushed = (b: Box): Box[] => {
    const dx = Math.max(EDGE - b.left, Math.min(0, window.width - EDGE - b.right));
    return dx ? [by(b, dx, 0)] : [];
  };
  const raised = (b: Box): Box[] => {
    const dy = Math.max(EDGE - b.top, Math.min(0, window.height - EDGE - b.bottom));
    return dy ? [by(b, 0, dy)] : [];
  };
  const at = (side: Side) => placeOn(side, anchor, size);
  const sides = SIDES.map(at);
  const below = at('bottom span-right');
  const above = at('top span-right');
  const past = inTheWay.flatMap((b) => [
    ...(b.top < above.bottom + GAP ? [['bottom', b.top - GAP - above.bottom] as const] : []),
    ...(b.bottom > below.top - GAP ? [['top', b.bottom + GAP - below.top] as const] : []),
  ].flatMap(([edge, dy]) => (edge === 'bottom' ? [above, at('top span-left')] : [below, at('bottom span-left')]).flatMap((p) => [p, ...pushed(p)]).map((p) => by(p, 0, dy))));
  const beside = inTheWay.flatMap((b) => SIDES.filter((s) => /^(right|left)/.test(s)).map((s) => {
    const p = at(s);
    return by(p, s.startsWith('right') ? Math.max(0, b.right + GAP - p.left) : Math.min(0, b.left - GAP - p.right), 0);
  }));
  return [...sides, ...pushed(below), ...pushed(above), ...raised(at('right span-bottom')), ...raised(at('left span-bottom')), ...[...past, ...beside].sort((a, b) => apart(a, anchor) - apart(b, anchor))];
}

let names = 0;
/** The name an element is an anchor by: its own, or one given now. */
function anchorName(el: HTMLElement): string {
  const own = getComputedStyle(el).getPropertyValue('anchor-name');
  if (own && own !== 'none') return own.split(',')[0]!.trim();
  const name = `--fc-anchor-${++names}`;
  el.style.setProperty('anchor-name', name);
  return name;
}

/** The word a tip belongs to. It stands just before it, but for a word in a box's name, whose tip stands at the end of the field. */
export const wordOf = (tip: Element) => document.querySelector<HTMLElement>(`[popovertarget="${tip.id}"]`);

/** Where each tip was put: beside what, and how far from its top left corner. */
const placed = new WeakMap<HTMLElement, { anchor: HTMLElement; dx: number; dy: number }>();

/**
 * Puts a tip that has just opened in its place. With `stay`, for one that is open already (the page scrolled, a list
 * opened): it stays where it is as long as that place is free and no free one is nearer to its word, so a kept tip never
 * moves without need, and one that had to go past its box comes back once there is room.
 */
export function placeTip(tip: HTMLElement, stay = false): void {
  if (!tip.isConnected || !tip.matches(':popover-open')) return;
  const others = [...document.querySelectorAll<HTMLElement>('.rj-tip:popover-open')].filter((t) => t !== tip);
  // Those inside it hang from it and move with it.
  const taken = others.filter((t) => !tip.contains(t)).map((t) => t.getBoundingClientRect());
  const clear = keepClear(tip).map((e) => e.getBoundingClientRect());
  const window = { width: innerWidth, height: innerHeight };
  const size = tip.getBoundingClientRect();
  // Worked out from its anchor: its own box is a frame behind while the page scrolls.
  const had = stay ? placed.get(tip) : undefined;
  // How far its free place is from the word; none is free until found so.
  let free = Infinity;
  if (had?.anchor.isConnected) {
    const from = had.anchor.getBoundingClientRect();
    const left = from.left + had.dx;
    const top = from.top + had.dy;
    const at = { left, top, right: left + size.width, bottom: top + size.height };
    if (cost(at, taken, clear, window) === 0) free = apart(at, from);
    if (free <= GAP) return;
  }
  // Around its word, or an inner one around the tip it is in, then the tips around that.
  const anchors: HTMLElement[] = [];
  for (let t = tip.parentElement?.closest<HTMLElement>('.rj-tip'); t; t = t.parentElement?.closest<HTMLElement>('.rj-tip')) anchors.push(t);
  const word = wordOf(tip);
  if (anchors.length === 0 && word) anchors.push(word);
  let best: { at: Box; from: Box; anchor: HTMLElement; cost: number } | null = null;
  for (const anchor of anchors) {
    const from = anchor.getBoundingClientRect();
    for (const at of placesAround(from, size, [...clear, ...taken], window)) {
      const c = cost(at, taken, clear, window);
      if (!best || c < best.cost) best = { at, from, anchor, cost: c };
    }
    if (best?.cost === 0) break;
  }
  if (!best || (free < Infinity && (best.cost > 0 || apart(best.at, best.from) >= free))) return;
  const dx = best.at.left - best.from.left;
  const dy = best.at.top - best.from.top;
  placed.set(tip, { anchor: best.anchor, dx, dy });
  // As a distance from the anchor, so the tip goes along when the page moves. The style's own choice of a side goes.
  tip.style.positionArea = tip.style.marginTop = '';
  tip.style.setProperty('position-anchor', anchorName(best.anchor));
  tip.style.setProperty('left', `calc(anchor(left) + ${dx}px)`);
  tip.style.setProperty('top', `calc(anchor(top) + ${dy}px)`);
}

/** While something scrolls or the window changes, an open tip keeps to its word: its place is worked out again. */
if (typeof window !== 'undefined') {
  let due = false;
  const again = (e: Event) => {
    if (due || (e.target instanceof Element && e.target.closest('.rj-tip')) || !document.querySelector('.rj-tip:popover-open')) return;
    due = true;
    requestAnimationFrame(() => {
      due = false;
      document.querySelectorAll<HTMLElement>('.rj-tip:popover-open').forEach((t) => placeTip(t, true));
    });
  };
  window.addEventListener('scroll', again, true);
  window.addEventListener('resize', again);
}

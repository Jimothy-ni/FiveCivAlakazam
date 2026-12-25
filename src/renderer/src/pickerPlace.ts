/**
 * Where an open list of choices goes: under its box, or over it when the room under it is too little and there is more
 * above; never higher than the room it has, so that its end and its own scrolling can be reached. A list that hangs past
 * the edge of its pane is cut there, and turning the wheel over it moves the pane instead.
 */
import type { CSSProperties } from 'react';

/** The most a list is high (rj-popover's own limit). */
const MOST = 260;
/** Between a list and its box, and between a list and the edge of its pane. */
const TO_BOX = 2;
const TO_EDGE = 8;

interface Span { top: number; bottom: number }

export function listPlace(box: Span, room: Span): CSSProperties {
  const under = room.bottom - box.bottom - TO_BOX - TO_EDGE;
  const over = box.top - room.top - TO_BOX - TO_EDGE;
  const height = (free: number) => Math.round(Math.max(0, Math.min(MOST, free)));
  return under < MOST && over > under
    ? { top: 'auto', bottom: '100%', marginTop: 0, marginBottom: TO_BOX, maxHeight: height(over) }
    : under < MOST ? { maxHeight: height(under) } : {};
}

/** What of the page an element can be seen in: its scrolling panes and dialog, and the window. */
export function roomOf(el: Element): Span {
  const room = { top: 0, bottom: window.innerHeight };
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflowY === 'visible') continue;
    const r = p.getBoundingClientRect();
    room.top = Math.max(room.top, r.top);
    room.bottom = Math.min(room.bottom, r.bottom);
  }
  return room;
}

/** The calendar steps of a new speed based on one of the game's, with its own list edits, in no project. */
import { newGameSpeed } from '../../src/core/factory';
import { itemCalendar, type CalendarStep } from '../../src/core/schema/gameSpeedCalendar';
import type { ModComponent } from '../../src/core/types';

export function speedSteps(lists: ModComponent['lists'], base: string): CalendarStep[] {
  return itemCalendar({ ...newGameSpeed('Speed'), row: { new: base }, ...(lists ? { lists } : {}) }, undefined, '').steps;
}

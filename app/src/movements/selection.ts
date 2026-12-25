import type { Command } from '../input/types';
import type { Movement } from './movements';

export interface SelectionState {
  index: number;
  confirmed: { movementId: Movement['id']; at: number } | null;
}

export const initialSelection: SelectionState = { index: 0, confirmed: null };

export function applyCommand(
  state: SelectionState,
  command: Command,
  movements: readonly Movement[],
  now: number,
): SelectionState {
  if (movements.length === 0) return state;
  switch (command) {
    case 'NEXT':
      return { ...state, index: (state.index + 1) % movements.length };
    case 'PREV':
      return { ...state, index: (state.index - 1 + movements.length) % movements.length };
    case 'CONFIRM':
      return { ...state, confirmed: { movementId: movements[state.index].id, at: now } };
  }
}

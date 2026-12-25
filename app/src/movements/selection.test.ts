import { describe, expect, it } from 'vitest';
import { MOVEMENTS } from './movements';
import { applyCommand, initialSelection } from './selection';

describe('seleção de movimentos', () => {
  it('NEXT avança circularmente sem confirmar', () => {
    let s = initialSelection;
    for (let i = 0; i < MOVEMENTS.length; i++) s = applyCommand(s, 'NEXT', MOVEMENTS, i);
    expect(s.index).toBe(0);
    expect(s.confirmed).toBeNull();
  });

  it('PREV volta circularmente', () => {
    const s = applyCommand(initialSelection, 'PREV', MOVEMENTS, 0);
    expect(s.index).toBe(MOVEMENTS.length - 1);
    expect(applyCommand(s, 'NEXT', MOVEMENTS, 1).index).toBe(0);
  });

  it('CONFIRM registra o movimento selecionado sem mudar a seleção', () => {
    let s = applyCommand(initialSelection, 'NEXT', MOVEMENTS, 1);
    s = applyCommand(s, 'CONFIRM', MOVEMENTS, 2);
    expect(s).toEqual({ index: 1, confirmed: { movementId: MOVEMENTS[1].id, at: 2 } });
    s = applyCommand(s, 'NEXT', MOVEMENTS, 3);
    expect(s.confirmed?.movementId).toBe(MOVEMENTS[1].id);
  });
});

import type { Command } from '../input/types';

export function TestControls({ onCommand }: { onCommand: (c: Command) => void }) {
  return (
    <section className="panel" aria-labelledby="test-title">
      <header className="panel-header">
        <h2 id="test-title">Comandos</h2>
      </header>
      <div className="btn-row">
        <button className="btn btn-prev" onClick={() => onCommand('PREV')}>
          ◀ PREV
        </button>
        <button className="btn btn-next" onClick={() => onCommand('NEXT')}>
          NEXT ▶
        </button>
        <button className="btn btn-confirm" onClick={() => onCommand('CONFIRM')}>
          CONFIRM
        </button>
      </div>
      <p className="muted small">
        <kbd>→</kbd> NEXT · <kbd>←</kbd> PREV · <kbd>Enter</kbd> CONFIRM
      </p>
    </section>
  );
}

import { useCallback, useRef, useState } from 'react';
import type { CommandEvent } from './input/types';
import { MOVEMENTS } from './movements/movements';
import { applyCommand, initialSelection } from './movements/selection';
import type { ExecutionResult, ProsthesisAdapter } from './output/ProsthesisAdapter';
import type { HistoryEntry } from './ui/HistoryPanel';

const HISTORY_LIMIT = 100;

export function useMovementControl(adapter: ProsthesisAdapter) {
  const [selection, setSelection] = useState(initialSelection);
  const selectionRef = useRef(selection);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [lastResult, setLastResult] = useState<ExecutionResult | null>(null);
  const nextId = useRef(1);
  const [announcement, setAnnouncement] = useState('');

  const handleCommand = useCallback(
    (event: CommandEvent) => {
      const selected = applyCommand(selectionRef.current, event.command, MOVEMENTS, event.timestamp);
      selectionRef.current = selected;
      setSelection(selected);

      const movement = MOVEMENTS[selected.index];
      const isConfirm = event.command === 'CONFIRM';
      const entry: HistoryEntry = {
        id: nextId.current++,
        at: event.timestamp,
        command: event.command,
        source: event.source,
        detail: `${isConfirm ? 'Confirmado' : 'Selecionado'}: ${movement.name}`,
        result: isConfirm ? 'pending' : null,
      };
      setAnnouncement(entry.detail);
      setHistory((entries) => [entry, ...entries].slice(0, HISTORY_LIMIT));
      if (!isConfirm) return;

      void adapter
        .execute(movement.id)
        .catch((err): ExecutionResult => ({ ok: false, frame: '', latencyMs: 0, error: String(err) }))
        .then((result) => {
          setLastResult(result);
          setHistory((entries) =>
            entries.map((e) => (e.id === entry.id ? { ...e, result: result.ok ? 'ok' : 'error', error: result.error } : e)),
          );
        });
    },
    [adapter],
  );

  const clearHistory = useCallback(() => setHistory([]), []);

  return { selection, history, lastResult, announcement, handleCommand, clearHistory };
}

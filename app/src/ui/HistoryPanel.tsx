import type { Command } from '../input/types';

export interface HistoryEntry {
  id: number;
  at: number;
  command: Command;
  source: string;
  detail: string;
  result: 'ok' | 'pending' | 'error' | null;
  error?: string;
}

const SOURCE_LABEL: Record<string, string> = {
  'camera-eyes': 'olhos',
  keyboard: 'teclado',
  manual: 'botão',
  eeg: 'EEG',
};

const time = (ms: number) => {
  const d = new Date(ms);
  return `${d.toLocaleTimeString('pt-BR', { hour12: false })}.${String(d.getMilliseconds()).padStart(3, '0')}`;
};

export function HistoryPanel({ entries, onClear }: { entries: HistoryEntry[]; onClear: () => void }) {
  return (
    <section className="panel" aria-labelledby="history-title">
      <header className="panel-header">
        <h2 id="history-title">Histórico</h2>
        <button className="btn btn-small" onClick={onClear} disabled={entries.length === 0}>
          Limpar
        </button>
      </header>
      {entries.length === 0 ? (
        <p className="muted">Nenhum comando ainda.</p>
      ) : (
        <ol className="history">
          {entries.map((e) => (
            <li key={e.id}>
              <time className="mono">{time(e.at)}</time>
              <span className={`cmd cmd-${e.command.toLowerCase()}`}>{e.command}</span>
              <span className="history-detail">
                {e.detail}
                {e.result === 'pending' && ' · enviando…'}
                {e.result === 'error' && ` · falha na saída${e.error ? `: ${e.error}` : ''}`}
              </span>
              <span className="muted small">{SOURCE_LABEL[e.source] ?? e.source}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

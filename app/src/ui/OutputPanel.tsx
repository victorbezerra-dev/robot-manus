import { useEffect, useState } from 'react';
import type { ConnectionState } from '../output/ProsthesisAdapter';
import type { OutputSettings } from '../settings/storage';

const STATUS_TEXT: Record<ConnectionState['status'], string> = {
  disconnected: 'Desconectado',
  connecting: 'Conectando…',
  connected: 'Conectado',
  error: 'Sem conexão',
};

const TONE: Record<ConnectionState['status'], string> = {
  disconnected: 'idle',
  connecting: 'warn',
  connected: 'ok',
  error: 'bad',
};

interface Props {
  output: OutputSettings;
  onChange: (output: OutputSettings) => void;
  connection: ConnectionState;
}

export function OutputPanel({ output, onChange, connection }: Props) {
  const [url, setUrl] = useState(output.url);
  useEffect(() => setUrl(output.url), [output.url]);
  const commitUrl = () => {
    const trimmed = url.trim();
    if (trimmed && trimmed !== output.url) onChange({ ...output, url: trimmed });
    else setUrl(output.url);
  };
  const raspberry = output.kind === 'raspberry';

  return (
    <section className="panel" aria-labelledby="output-title">
      <header className="panel-header">
        <h2 id="output-title">Saída</h2>
        <span className={`chip tone-${TONE[connection.status]}`}>
          <span className="chip-dot" aria-hidden="true" />
          <span className="chip-value">{STATUS_TEXT[connection.status]}</span>
        </span>
      </header>
      <div className="field">
        <label htmlFor="out-kind">Destino dos comandos</label>
        <select
          id="out-kind"
          value={output.kind}
          onChange={(e) => onChange({ ...output, kind: e.target.value as OutputSettings['kind'] })}
        >
          <option value="simulated">Simulador</option>
          <option value="raspberry">Raspberry Pi (cabo USB)</option>
        </select>
      </div>
      {raspberry && (
        <div className="field">
          <label htmlFor="out-url">Endereço do receptor</label>
          <input
            id="out-url"
            type="text"
            spellCheck={false}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={commitUrl}
            onKeyDown={(e) => e.key === 'Enter' && commitUrl()}
          />
        </div>
      )}
      {connection.detail && (
        <p className={connection.status === 'error' ? 'warn' : 'muted small'}>{connection.detail}</p>
      )}
    </section>
  );
}

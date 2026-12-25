import type { Movement } from '../movements/movements';
import type { ConnectionState, ExecutionResult } from '../output/ProsthesisAdapter';
import { HandFigure } from './HandFigure';

interface Props {
  confirmed: Movement | null;
  confirmedAt: number | null;
  adapterName: string;
  simulated: boolean;
  connection: ConnectionState;
  lastResult: ExecutionResult | null;
}

export function ProsthesisPanel({ confirmed, confirmedAt, adapterName, simulated, connection, lastResult }: Props) {
  return (
    <section className="panel prosthesis" aria-labelledby="prosthesis-title">
      <header className="panel-header">
        <h2 id="prosthesis-title">Último confirmado</h2>
        <span className="tag tag-sim">{simulated ? 'Simulação' : adapterName}</span>
      </header>
      {confirmed ? (
        <div className="confirmed-frame">
          <HandFigure movement={confirmed.id} className="hand-confirmed" />
          <p className="confirmed-name">✓ {confirmed.name}</p>
          <p className="muted">
            {confirmedAt ? new Date(confirmedAt).toLocaleTimeString('pt-BR') : '—'}
          </p>
        </div>
      ) : (
        <div className="confirmed-frame is-empty">
          <p>Nenhum</p>
        </div>
      )}
      <div className="adapter-box">
        <p>
          Saída: <strong>{adapterName}</strong>
          {!simulated && ` · ${connection.status === 'connected' ? 'conectado' : 'sem conexão'}`}
        </p>
        {lastResult && (
          <p className="mono">
            {lastResult.ok ? '→ ' : '✗ '}
            {lastResult.frame.trim()}
            {lastResult.ok
              ? ` · ${simulated ? 'ack simulado' : 'confirmado pelo Pi em'} ${lastResult.latencyMs} ms`
              : ` · ${lastResult.error}`}
          </p>
        )}
      </div>
    </section>
  );
}

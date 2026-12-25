import { useCallback, useSyncExternalStore } from 'react';
import { EEG_HISTORY, EEG_SIGNAL_POINTS, type EegMetrics, type EegProvider, type EegStatus } from '../input/EegProvider';

const WIDTH = 300;
const HEIGHT = 84;
const SPECTRUM_MIN_HZ = 1;
const SPECTRUM_MAX_HZ = 30;
const ALPHA_HZ = [8, 13] as const;

function describe(status: EegStatus): { text: string; tone: string; detail: string | null } {
  if (status.link === 'off') return { text: 'Desligado', tone: 'idle', detail: null };
  if (status.link !== 'connected') {
    return { text: 'Sem conexão', tone: status.link === 'error' ? 'bad' : 'warn', detail: null };
  }
  switch (status.phase) {
    case 'ready':
      return { text: 'Pronto', tone: 'ok', detail: `Separação ${status.separation ?? '–'}` };
    case 'weak':
      return { text: 'Sinal fraco', tone: 'bad', detail: `Separação ${status.separation ?? '–'}` };
    case 'calibrating':
      return {
        text: 'Calibrando',
        tone: 'warn',
        detail: status.eyes === 'closed' ? 'Olhos fechados' : status.eyes === 'open' ? 'Olhos abertos' : null,
      };
    case 'idle':
      return { text: 'Não calibrado', tone: 'warn', detail: null };
    default:
      return { text: 'Sem sinal', tone: 'bad', detail: null };
  }
}

const toPoints = (values: readonly number[], x: (i: number) => number, y: (v: number) => number) =>
  values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

function RatioChart({ ratios, threshold }: Pick<EegMetrics, 'ratios' | 'threshold'>) {
  const current = ratios[ratios.length - 1];
  const y = (v: number) => HEIGHT - Math.min(1, Math.max(0, v)) * HEIGHT;
  const x = (i: number) => WIDTH - ((ratios.length - 1 - i) / (EEG_HISTORY - 1)) * WIDTH;

  return (
    <figure className="eeg-chart">
      <figcaption>
        <span>Razão alfa</span>
        <strong>{current === undefined ? '–' : current.toFixed(2)}</strong>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Razão alfa atual ${current?.toFixed(2) ?? 'indisponível'}, limiar ${threshold?.toFixed(2) ?? 'não calibrado'}`}
      >
        {threshold !== null && (
          <>
            <line className="eeg-threshold" x1="0" x2={WIDTH} y1={y(threshold)} y2={y(threshold)} />
            <text className="eeg-label" x="4" y={y(threshold) - 4}>
              limiar {threshold.toFixed(2)}
            </text>
          </>
        )}
        <polyline className="eeg-line" points={toPoints(ratios, x, y)} />
      </svg>
    </figure>
  );
}

function SignalChart({ signal }: Pick<EegMetrics, 'signal'>) {
  const min = Math.min(...signal);
  const span = Math.max(...signal) - min || 1;
  const x = (i: number) => WIDTH - ((signal.length - 1 - i) / (EEG_SIGNAL_POINTS - 1)) * WIDTH;
  const y = (v: number) => HEIGHT - 4 - ((v - min) / span) * (HEIGHT - 8);

  return (
    <figure className="eeg-chart">
      <figcaption>
        <span>Sinal filtrado</span>
      </figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Sinal filtrado do EEG nos últimos 10 segundos">
        <polyline className="eeg-line eeg-signal" points={toPoints(signal, x, y)} />
      </svg>
    </figure>
  );
}

function SpectrumChart({ spectrum }: Pick<EegMetrics, 'spectrum'>) {
  const logs = spectrum.map((p) => Math.log10(Math.max(p, 1e-9)));
  const min = Math.min(...logs);
  const span = Math.max(...logs) - min || 1;
  const hz = (f: number) => ((f - SPECTRUM_MIN_HZ) / (SPECTRUM_MAX_HZ - SPECTRUM_MIN_HZ)) * WIDTH;
  const y = (v: number) => HEIGHT - 4 - ((v - min) / span) * (HEIGHT - 8);
  const x = (i: number) => hz(SPECTRUM_MIN_HZ + i);

  return (
    <figure className="eeg-chart">
      <figcaption>
        <span>Espectro</span>
      </figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Espectro do sinal, com a faixa alfa de 8 a 13 Hz destacada">
        <rect className="eeg-band" x={hz(ALPHA_HZ[0])} width={hz(ALPHA_HZ[1]) - hz(ALPHA_HZ[0])} y="0" height={HEIGHT} />
        <text className="eeg-label" x={hz(ALPHA_HZ[0]) + 4} y="12">
          alfa
        </text>
        <polyline className="eeg-line" points={toPoints(logs, x, y)} />
      </svg>
    </figure>
  );
}

interface Props {
  provider: EegProvider;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}

export function EegPanel({ provider, enabled, onChange }: Props) {
  const subscribeStatus = useCallback((cb: () => void) => provider.subscribeStatus(cb), [provider]);
  const subscribeMetrics = useCallback((cb: () => void) => provider.subscribeMetrics(cb), [provider]);
  const status = useSyncExternalStore(subscribeStatus, () => provider.getStatus());
  const metrics = useSyncExternalStore(subscribeMetrics, () => provider.getMetrics());
  const { text, tone, detail } = describe(status);
  const connected = status.link === 'connected';

  return (
    <section className="panel" aria-labelledby="eeg-title">
      <header className="panel-header">
        <h2 id="eeg-title">EEG</h2>
        <span className={`chip tone-${tone}`}>
          <span className="chip-dot" aria-hidden="true" />
          <span className="chip-value">{text}</span>
        </span>
      </header>
      <label className="eeg-switch">
        <input type="checkbox" checked={enabled} onChange={(e) => onChange(e.target.checked)} /> Confirmar pelo EEG
      </label>
      {enabled && (
        <div className="btn-row">
          <button
            className="btn btn-small"
            disabled={!connected || status.phase === 'calibrating' || status.phase === 'waiting'}
            onClick={() => provider.calibrate()}
          >
            Calibrar
          </button>
        </div>
      )}
      {detail && <p className={status.phase === 'weak' ? 'warn' : 'muted small'}>{detail}</p>}
      {connected && (
        <>
          {metrics.signal.length > 1 && <SignalChart signal={metrics.signal} />}
          <RatioChart ratios={metrics.ratios} threshold={metrics.threshold} />
          {metrics.spectrum.length > 1 && <SpectrumChart spectrum={metrics.spectrum} />}
        </>
      )}
    </section>
  );
}

import type { CancelReason, GestureSnapshot } from '../gesture/recognizer';
import type { CameraProviderStatus } from '../vision/CameraEyeProvider';

const CANCEL_TEXT: Record<CancelReason, string> = {
  tracking_lost: 'rosto perdido',
  frame_gap: 'processamento interrompido',
  released_early: 'gesto curto demais',
  short_blink: 'piscada ignorada',
  return_timeout: 'não voltou ao centro a tempo',
  closed_too_long: 'olhos fechados por tempo demais',
  wandered: 'olhar fora do centro',
  ambiguous: 'piscadela não terminou com os olhos abertos',
};

type Tone = 'ok' | 'warn' | 'bad' | 'idle';

function describeGesture(g: GestureSnapshot): { text: string; tone: Tone } {
  switch (g.phase) {
    case 'no_tracking':
      return { text: 'Sem rosto', tone: 'bad' };
    case 'waiting_neutral':
      return { text: 'Abra os olhos', tone: 'warn' };
    case 'ready':
      return { text: 'Pronto', tone: 'ok' };
    case 'looking_right':
      return g.armed
        ? { text: 'NEXT: volte ao centro', tone: 'ok' }
        : { text: 'NEXT: continue olhando à direita', tone: 'warn' };
    case 'winking': {
      const name = g.gesture === 'prev' ? 'PREV' : 'NEXT';
      return g.armed
        ? { text: `${name}: abra o olho`, tone: 'ok' }
        : { text: `${name}: mantenha fechado`, tone: 'warn' };
    }
    case 'eyes_closed':
      return g.armed
        ? { text: 'CONFIRM: abra os olhos', tone: 'ok' }
        : { text: 'CONFIRM: mantenha fechados', tone: 'warn' };
  }
}

function describe(s: CameraProviderStatus): { text: string; tone: Tone } {
  if (s.camera !== 'on') return { text: 'Câmera desligada', tone: 'idle' };
  if (s.calibrating) return { text: 'Calibrando', tone: 'warn' };
  if (!s.calibration) return { text: 'Não calibrado', tone: 'warn' };
  if (s.calibrationMismatch) return { text: 'Recalibre', tone: 'warn' };
  return describeGesture(s.gesture);
}

function Bar({ label, value, armed, id }: { label: string; value: number; armed: boolean; id: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="bar">
      <div className="bar-label">
        <span id={id}>{label}</span>
        <span>{armed ? 'armado' : `${pct}%`}</span>
      </div>
      <div className="progress" role="progressbar" aria-labelledby={id} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className={`progress-fill${armed ? ' fill-armed' : ''}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const fmt = (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? '—' : v.toFixed(digits));

const EYES_TEXT = { open: 'abertos', closed: 'fechados', wink_left: 'só o esquerdo fechado', wink_right: 'só o direito fechado' };

export function GestureStatus({ status }: { status: CameraProviderStatus }) {
  const { text, tone } = describe(status);
  const g = status.gesture;
  const active = status.camera === 'on' && !!status.calibration && !status.calibrationMismatch && !status.calibrating;
  const bar = (kind: GestureSnapshot['gesture']) => ({
    value: active && g.gesture === kind ? g.progress : 0,
    armed: active && g.gesture === kind && g.armed,
  });
  const f = status.frame;
  const wink = status.scheme === 'wink';

  return (
    <section className="panel" aria-labelledby="gesture-title">
      <header className="panel-header">
        <h2 id="gesture-title">Gesto</h2>
        <span className="tag">{wink ? 'Piscadela' : 'Olhar lateral'}</span>
      </header>
      <p className={`gesture-state tone-${tone}`}>{text}</p>
      <Bar id="bar-confirm" label="CONFIRM" {...bar('confirm')} />
      {wink ? (
        <>
          <Bar id="bar-next" label="NEXT" {...bar('next')} />
          <Bar id="bar-prev" label="PREV" {...bar('prev')} />
        </>
      ) : (
        <Bar id="bar-next" label="NEXT" {...bar('next')} />
      )}
      {active && status.lastCancel && <p className="muted small">{CANCEL_TEXT[status.lastCancel.reason]}</p>}
      <details className="signals">
        <summary>Sinais</summary>
        <dl>
          <dt>Olhos</dt>
          <dd>{f?.tracking ? EYES_TEXT[f.eyes] : '—'}</dd>
          <dt>Fechamento esq. / dir. (0–1)</dt>
          <dd>
            {fmt(f?.closure?.left)} / {fmt(f?.closure?.right)}
          </dd>
          {!wink && (
            <>
              <dt>Olhar</dt>
              <dd>{f?.tracking ? { center: 'centro', right: 'direita', other: 'outro' }[f.gaze] : '—'}</dd>
              <dt>Olhar horiz. (0=centro, 1=direita)</dt>
              <dd>{fmt(f?.gazeValue)}</dd>
            </>
          )}
          <dt>Taxa de processamento</dt>
          <dd>{status.camera === 'on' ? `${status.fps.toFixed(0)} fps (${status.delegate ?? '—'})` : '—'}</dd>
        </dl>
      </details>
    </section>
  );
}

import type { CalibrationSnapshot } from '../gesture/CalibrationSession';

interface Props {
  snapshot: CalibrationSnapshot;
  faceDetected: boolean;
  onCancel: () => void;
}

export function CalibrationOverlay({ snapshot, faceDetected, onCancel }: Props) {
  const { step, stepIndex, totalSteps, phase, progress, message } = snapshot;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="calib-title">
      <div className="overlay-card">
        <p className="muted">
          Calibração · etapa {stepIndex + 1} de {totalSteps}
        </p>
        <h2 id="calib-title" className="calib-title">
          {step.title} {step.id === 'right' && <span aria-hidden="true">→</span>}
        </h2>
        <p className="calib-hint">{step.hint}</p>
        <p className={`calib-phase ${phase}`} aria-live="assertive">
          {phase === 'prep' ? 'Prepare-se…' : 'Mantenha a posição'}
        </p>
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <div className={`progress-fill ${phase === 'capture' ? 'fill-capture' : 'fill-prep'}`} style={{ width: `${progress * 100}%` }} />
        </div>
        {!faceDetected && <p className="warn">Enquadre o rosto na câmera.</p>}
        {message && <p className="warn">{message}</p>}
        <button className="btn" onClick={onCancel}>
          Cancelar calibração
        </button>
      </div>
    </div>
  );
}

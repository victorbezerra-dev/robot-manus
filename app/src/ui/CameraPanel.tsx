import { useEffect, useRef } from 'react';
import type { CameraEyeProvider, CameraProviderStatus } from '../vision/CameraEyeProvider';
import { beep, unlockAudio } from './beep';
import { CalibrationOverlay } from './CalibrationOverlay';

interface Props {
  provider: CameraEyeProvider;
  status: CameraProviderStatus;
  showPreview: boolean;
  onTogglePreview: (show: boolean) => void;
}

export function CameraPanel({ provider, status, showPreview, onTogglePreview }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const on = status.camera === 'on';
  const starting = status.camera === 'starting';

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = on && showPreview ? provider.getStream() : null;
  }, [on, showPreview, provider]);

  useCalibrationBeeps(status);

  return (
    <section className="panel" aria-labelledby="camera-title">
      <header className="panel-header">
        <h2 id="camera-title">Câmera</h2>
      </header>

      <div className="btn-row">
        <button className="btn btn-primary" onClick={() => void provider.start()} disabled={on || starting}>
          {starting ? 'Iniciando…' : 'Iniciar'}
        </button>
        <button className="btn" onClick={() => provider.stop()} disabled={!on && !starting}>
          Pausar
        </button>
        <button
          className="btn"
          onClick={() => {
            unlockAudio();
            provider.startCalibration();
          }}
          disabled={!on || !!status.calibrating}
        >
          {status.calibration && !status.calibrationMismatch ? 'Recalibrar' : 'Calibrar'}
        </button>
      </div>

      {status.model === 'loading' && <p className="info">Carregando modelo…</p>}
      {status.modelError && <p className="error" role="alert">{status.modelError}</p>}
      {status.cameraError && <p className="error" role="alert">{status.cameraError.message}</p>}
      {status.calibrationError && <p className="error" role="alert">Calibração falhou: {status.calibrationError}</p>}
      {on && !status.calibration && !status.calibrating && (
        <p className="warn">Calibre para usar os olhos.</p>
      )}
      {status.calibrationMismatch && !status.calibrating && (
        <p className="warn">Recalibre: a calibração é de outro esquema.</p>
      )}
      {status.gazeSourceUnavailable && (
        <p className="warn">Recalibre ou troque a fonte do olhar.</p>
      )}

      <label className="check">
        <input type="checkbox" checked={showPreview} onChange={(e) => onTogglePreview(e.target.checked)} />
        Mostrar webcam
      </label>
      {showPreview && (
        <div className="preview">
          <video ref={videoRef} muted playsInline autoPlay />
          {!on && <p className="preview-empty">Câmera desligada</p>}
          {on && (
            <span className={`preview-badge ${status.faceDetected ? 'ok' : 'bad'}`}>
              {status.faceDetected ? 'Rosto detectado' : 'Sem rosto'}
            </span>
          )}
        </div>
      )}

      {status.calibrating && (
        <CalibrationOverlay
          snapshot={status.calibrating}
          faceDetected={status.faceDetected}
          onCancel={() => provider.cancelCalibration()}
        />
      )}
    </section>
  );
}

function useCalibrationBeeps(status: CameraProviderStatus) {
  const prev = useRef<CameraProviderStatus['calibrating']>(null);
  useEffect(() => {
    const before = prev.current;
    const now = status.calibrating;
    prev.current = now;
    const wasCapturing = before?.phase === 'capture';
    const isCapturing = now?.phase === 'capture';
    const sameStep = before?.stepIndex === now?.stepIndex;
    if (isCapturing && !(wasCapturing && sameStep)) beep(988, 160);
    else if (wasCapturing && !(isCapturing && sameStep)) beep(523, 260);
  }, [status.calibrating]);
}

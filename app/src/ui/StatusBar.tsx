import type { CameraProviderStatus } from '../vision/CameraEyeProvider';

export type Tone = 'ok' | 'warn' | 'bad' | 'idle';

function Chip({ label, value, tone }: { label: string; value: string; tone: Tone }) {
  return (
    <li className={`chip tone-${tone}`}>
      <span className="chip-dot" aria-hidden="true" />
      <span className="chip-label">{label}</span>
      <span className="chip-value">{value}</span>
    </li>
  );
}

export function StatusBar({
  status,
  outputLabel,
  outputTone,
}: {
  status: CameraProviderStatus;
  outputLabel: string;
  outputTone: Tone;
}) {
  const camera: [string, Tone] =
    status.camera === 'on'
      ? ['ativa', 'ok']
      : status.camera === 'starting'
        ? [status.model === 'loading' ? 'carregando modelo' : 'iniciando', 'warn']
        : status.camera === 'error' || status.model === 'error'
          ? ['erro', 'bad']
          : ['desligada', 'idle'];
  const face: [string, Tone] =
    status.camera !== 'on' ? ['—', 'idle'] : status.faceDetected ? ['detectado', 'ok'] : ['não detectado', 'bad'];
  const calib: [string, Tone] = status.calibrating
    ? ['em andamento', 'warn']
    : status.calibration && status.calibrationMismatch
      ? ['outro esquema', 'warn']
      : status.calibration
        ? [`ok · ${new Date(status.calibration.createdAt).toLocaleDateString('pt-BR')}`, 'ok']
        : ['pendente', 'warn'];

  return (
    <ul className="status-bar" aria-label="Indicadores">
      <Chip label="Câmera" value={camera[0]} tone={camera[1]} />
      <Chip label="Rosto" value={face[0]} tone={face[1]} />
      <Chip label="Calibração" value={calib[0]} tone={calib[1]} />
      <Chip label="Saída" value={outputLabel} tone={outputTone} />
    </ul>
  );
}

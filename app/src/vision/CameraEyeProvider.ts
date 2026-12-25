import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { supportsScheme, type Calibration } from '../gesture/calibration';
import { CalibrationSession, type CalibrationSnapshot } from '../gesture/CalibrationSession';
import type { ControlScheme, RecognitionSettings } from '../gesture/config';
import type { EyeFeatures } from '../gesture/features';
import { FrameClassifier, type FrameClassification } from '../gesture/FrameClassifier';
import { GazeStateMachine } from '../gesture/GazeStateMachine';
import type { GestureEvent, GestureSnapshot } from '../gesture/recognizer';
import { WinkStateMachine } from '../gesture/WinkStateMachine';
import { Emitter } from '../shared/emitter';
import type { CommandEvent, CommandListener, InputProvider } from '../input/types';
import { CameraError, openCamera, stopStream, type CameraErrorKind } from './camera';
import { extractEyeFeatures } from './eyeFeatures';
import { createFaceLandmarker } from './faceLandmarker';

export interface CameraProviderStatus {
  camera: 'off' | 'starting' | 'on' | 'error';
  cameraError: { kind: CameraErrorKind; message: string } | null;
  model: 'not_loaded' | 'loading' | 'ready' | 'error';
  modelError: string | null;
  delegate: 'GPU' | 'CPU' | null;
  faceDetected: boolean;
  calibration: Calibration | null;
  calibrating: CalibrationSnapshot | null;
  calibrationError: string | null;
  scheme: ControlScheme;
  calibrationMismatch: boolean;
  gazeSourceUnavailable: boolean;
  gesture: GestureSnapshot;
  frame: FrameClassification | null;
  lastCancel: Extract<GestureEvent, { type: 'cancelled' }> | null;
  fps: number;
}

export interface CameraEyeProviderOptions {
  settings: RecognitionSettings;
  calibration: Calibration | null;
  onCalibrationChange?: (calibration: Calibration) => void;
}

const STATUS_INTERVAL_MS = 50;

export class CameraEyeProvider implements InputProvider {
  readonly id = 'camera-eyes';
  readonly label = 'Câmera (olhos)';

  private commands = new Emitter<CommandEvent>();
  private statusEmitter = new Emitter<CameraProviderStatus>();
  private status: CameraProviderStatus;
  private published: CameraProviderStatus;
  private lastStatusEmit = 0;

  private settings: RecognitionSettings;
  private machine: GazeStateMachine | WinkStateMachine;
  private classifier: FrameClassifier | null = null;
  private session: CalibrationSession | null = null;
  private onCalibrationChange?: (c: Calibration) => void;

  private landmarker: FaceLandmarker | null = null;
  private landmarkerPromise: Promise<FaceLandmarker> | null = null;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private rafId: number | null = null;
  private runToken = 0;
  private lastVideoTime = -1;
  private lastDetectTs = 0;
  private fpsEma = 0;
  private lastFrameT = 0;

  constructor(options: CameraEyeProviderOptions) {
    this.settings = options.settings;
    this.onCalibrationChange = options.onCalibrationChange;
    this.machine = createMachine(this.settings);
    this.status = {
      camera: 'off',
      cameraError: null,
      model: 'not_loaded',
      modelError: null,
      delegate: null,
      faceDetected: false,
      calibration: null,
      calibrating: null,
      calibrationError: null,
      scheme: this.settings.controlScheme,
      calibrationMismatch: false,
      gazeSourceUnavailable: false,
      gesture: this.machine.getSnapshot(),
      frame: null,
      lastCancel: null,
      fps: 0,
    };
    this.published = this.status;
    this.applyCalibration(options.calibration);
  }

  subscribe(listener: CommandListener): () => void {
    return this.commands.subscribe(listener);
  }

  async start(): Promise<void> {
    if (this.status.camera === 'on' || this.status.camera === 'starting') return;
    const token = ++this.runToken;
    this.setStatus({ camera: 'starting', cameraError: null }, true);

    try {
      await this.ensureLandmarker();
    } catch (err) {
      if (token !== this.runToken) return;
      this.setStatus({ camera: 'off', model: 'error', modelError: (err as Error).message }, true);
      return;
    }
    if (token !== this.runToken) return;

    let stream: MediaStream;
    try {
      stream = await openCamera();
    } catch (err) {
      if (token !== this.runToken) return;
      const e = err instanceof CameraError ? err : new CameraError('unknown', String(err));
      this.setStatus({ camera: 'error', cameraError: { kind: e.kind, message: e.message } }, true);
      return;
    }
    if (token !== this.runToken) {
      stopStream(stream);
      return;
    }

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    try {
      await video.play();
    } catch (err) {
      stopStream(stream);
      if (token !== this.runToken) return;
      this.setStatus({ camera: 'error', cameraError: { kind: 'unknown', message: `Falha ao reproduzir o vídeo: ${(err as Error).message}` } }, true);
      return;
    }
    if (token !== this.runToken) {
      stopStream(stream);
      return;
    }

    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', this.onTrackEnded);
    }
    this.stream = stream;
    this.video = video;
    this.machine.reset();
    this.lastVideoTime = -1;
    this.lastFrameT = 0;
    this.setStatus({ camera: 'on' }, true);
    this.startLoop();
  }

  stop(): void {
    this.runToken++;
    this.stopLoop();
    this.releaseCamera();
    this.session = null;
    this.machine.reset();
    this.rebuildClassifier(this.status.calibration);
    this.setStatus(
      {
        camera: this.status.camera === 'error' ? 'error' : 'off',
        faceDetected: false,
        calibrating: null,
        frame: null,
        gesture: this.machine.getSnapshot(),
        fps: 0,
      },
      true,
    );
  }

  dispose(): void {
    this.stop();
    this.landmarker?.close();
    this.landmarker = null;
    this.landmarkerPromise = null;
    this.setStatus({ model: 'not_loaded', delegate: null }, true);
  }

  getStatus(): CameraProviderStatus {
    return this.published;
  }

  subscribeStatus(listener: (s: CameraProviderStatus) => void): () => void {
    return this.statusEmitter.subscribe(listener);
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  updateSettings(settings: RecognitionSettings): void {
    const schemeChanged = settings.controlScheme !== this.settings.controlScheme;
    this.settings = settings;
    if (schemeChanged) {
      this.session = null;
      this.machine = createMachine(settings);
      this.applyCalibration(this.status.calibration);
      this.setStatus({ calibrating: null }, true);
      return;
    }
    this.machine.setConfig(settings);
    this.classifier?.setConfig(settings);
    this.setStatus({ gazeSourceUnavailable: this.isGazeSourceUnavailable(this.status.calibration) }, true);
  }

  startCalibration(): void {
    if (this.status.camera !== 'on') return;
    this.machine.reset();
    this.session = new CalibrationSession(performance.now(), this.settings.controlScheme);
    this.setStatus({ calibrating: this.session.snapshot(), calibrationError: null, gesture: this.machine.getSnapshot() }, true);
  }

  cancelCalibration(): void {
    this.session = null;
    this.setStatus({ calibrating: null }, true);
  }

  private ensureLandmarker(): Promise<FaceLandmarker> {
    if (this.landmarker) return Promise.resolve(this.landmarker);
    if (!this.landmarkerPromise) {
      this.setStatus({ model: 'loading', modelError: null }, true);
      this.landmarkerPromise = createFaceLandmarker().then(
        ({ landmarker, delegate }) => {
          this.landmarker = landmarker;
          this.setStatus({ model: 'ready', delegate }, true);
          return landmarker;
        },
        (err) => {
          this.landmarkerPromise = null;
          throw err;
        },
      );
    }
    return this.landmarkerPromise;
  }

  private startLoop() {
    if (this.rafId !== null) return;
    const loop = () => {
      this.rafId = requestAnimationFrame(loop);
      this.tick();
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private stopLoop() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  private releaseCamera() {
    if (this.stream) {
      for (const track of this.stream.getVideoTracks()) track.removeEventListener('ended', this.onTrackEnded);
    }
    stopStream(this.stream);
    this.stream = null;
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
    }
    this.video = null;
  }

  private onTrackEnded = () => {
    this.stop();
    this.setStatus({ camera: 'error', cameraError: { kind: 'unavailable', message: 'A câmera foi desconectada ou interrompida.' } }, true);
  };

  private tick() {
    const video = this.video;
    const landmarker = this.landmarker;
    if (!video || !landmarker || video.readyState < 2) return;
    if (video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;

    const t = Math.max(performance.now(), this.lastDetectTs + 1);
    this.lastDetectTs = t;

    let features: EyeFeatures | null;
    try {
      features = extractEyeFeatures(landmarker.detectForVideo(video, t));
    } catch (err) {
      this.stop();
      this.setStatus({ model: 'error', modelError: `Erro durante a inferência: ${(err as Error).message}` }, true);
      return;
    }

    if (this.lastFrameT > 0) {
      const inst = 1000 / Math.max(1, t - this.lastFrameT);
      this.fpsEma = this.fpsEma ? this.fpsEma * 0.9 + inst * 0.1 : inst;
    }
    this.lastFrameT = t;
    this.processFrame(t, features);
  }

  private processFrame(t: number, features: EyeFeatures | null) {
    const patch: Partial<CameraProviderStatus> = { faceDetected: features !== null, fps: this.fpsEma };
    let force = features !== null !== this.status.faceDetected;

    if (this.session) {
      const snap = this.session.feed(t, features);
      patch.calibrating = snap;
      force ||= snap.stepIndex !== this.status.calibrating?.stepIndex || snap.phase !== this.status.calibrating?.phase;
      if (snap.status !== 'running') {
        const result = this.session.result;
        this.session = null;
        patch.calibrating = null;
        force = true;
        if (result?.ok) {
          this.applyCalibration(result.calibration);
          this.onCalibrationChange?.(result.calibration);
        } else {
          patch.calibrationError = result?.error ?? 'Calibração falhou.';
        }
      }
    } else if (this.classifier) {
      const frame = this.classifier.classify(features);
      const events = this.machine.update({ t, tracking: frame.tracking, eyes: frame.eyes, gaze: frame.gaze });
      patch.frame = frame;
      for (const e of events) {
        force = true;
        if (e.type === 'command') {
          this.commands.emit({ command: e.command, source: this.id, timestamp: Date.now() });
        } else {
          patch.lastCancel = e;
        }
      }
      const before = this.status.gesture;
      const gesture = this.machine.getSnapshot();
      patch.gesture = gesture;
      force ||= before.phase !== gesture.phase || before.armed !== gesture.armed;
    }

    this.setStatus(patch, force);
  }

  private applyCalibration(calibration: Calibration | null) {
    this.rebuildClassifier(calibration);
    this.machine.reset();
    this.setStatus(
      {
        calibration,
        calibrationError: null,
        scheme: this.settings.controlScheme,
        calibrationMismatch: !!calibration && !supportsScheme(calibration, this.settings.controlScheme),
        gazeSourceUnavailable: this.isGazeSourceUnavailable(calibration),
        gesture: this.machine.getSnapshot(),
      },
      true,
    );
  }

  private rebuildClassifier(c: Calibration | null) {
    const scheme = this.settings.controlScheme;
    this.classifier = c && supportsScheme(c, scheme) ? new FrameClassifier(c, this.settings, scheme) : null;
  }

  private isGazeSourceUnavailable(c: Calibration | null) {
    if (!c || this.settings.controlScheme !== 'gaze') return false;
    const src = this.settings.gazeSource;
    return (src === 'iris' && !c.iris) || (src === 'blendshapes' && !c.blend);
  }

  private setStatus(patch: Partial<CameraProviderStatus>, force = false) {
    this.status = { ...this.status, ...patch };
    const now = performance.now();
    if (!force && now - this.lastStatusEmit < STATUS_INTERVAL_MS) return;
    this.lastStatusEmit = now;
    this.published = this.status;
    this.statusEmitter.emit(this.status);
  }
}

function createMachine(settings: RecognitionSettings) {
  return settings.controlScheme === 'wink' ? new WinkStateMachine(settings) : new GazeStateMachine(settings);
}

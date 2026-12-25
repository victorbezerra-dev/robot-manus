import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RecognitionSettings } from './gesture/config';
import { EegProvider, isBlockedInEegMode } from './input/EegProvider';
import { KeyboardProvider } from './input/KeyboardProvider';
import { ManualProvider } from './input/ManualProvider';
import { connectProviders, type CommandEvent } from './input/types';
import { MOVEMENTS } from './movements/movements';
import type { ConnectionState, ProsthesisAdapter } from './output/ProsthesisAdapter';
import { SimulatedAdapter } from './output/SimulatedAdapter';
import { WebSocketAdapter } from './output/WebSocketAdapter';
import {
  loadCalibration,
  loadEegEnabled,
  loadOutput,
  loadSettings,
  saveCalibration,
  saveEegEnabled,
  saveOutput,
  saveSettings,
  type OutputSettings,
} from './settings/storage';
import { CameraPanel } from './ui/CameraPanel';
import { EegPanel } from './ui/EegPanel';
import { GestureStatus } from './ui/GestureStatus';
import { HistoryPanel } from './ui/HistoryPanel';
import { MovementCarousel } from './ui/MovementCarousel';
import { OutputPanel } from './ui/OutputPanel';
import { ProsthesisPanel } from './ui/ProsthesisPanel';
import { SettingsPanel } from './ui/SettingsPanel';
import { StatusBar, type Tone } from './ui/StatusBar';
import { TestControls } from './ui/TestControls';
import { controlHint } from './ui/controlHint';
import { useAdapterConnection } from './ui/useAdapterConnection';
import { useCameraStatus } from './ui/useCameraStatus';
import { useMovementControl } from './useMovementControl';
import { CameraEyeProvider } from './vision/CameraEyeProvider';

function describeOutput(adapter: ProsthesisAdapter, connection: ConnectionState): [string, Tone] {
  if (adapter.simulated) return ['simulada', 'idle'];
  if (connection.status === 'connected') return ['Pi conectado', 'ok'];
  if (connection.status === 'connecting') return ['conectando ao Pi', 'warn'];
  return ['Pi sem conexão', 'bad'];
}

export default function App() {
  const [settings, setSettings] = useState<RecognitionSettings>(loadSettings);
  const [camera] = useState(
    () => new CameraEyeProvider({ settings: loadSettings(), calibration: loadCalibration(), onCalibrationChange: saveCalibration }),
  );
  const [keyboard] = useState(() => new KeyboardProvider());
  const [manual] = useState(() => new ManualProvider());
  const [eeg] = useState(() => new EegProvider());
  const [eegEnabled, setEegEnabled] = useState(loadEegEnabled);
  const [output, setOutput] = useState<OutputSettings>(loadOutput);
  const adapter = useMemo<ProsthesisAdapter>(
    () => (output.kind === 'raspberry' ? new WebSocketAdapter(output.url) : new SimulatedAdapter()),
    [output.kind, output.url],
  );
  const connection = useAdapterConnection(adapter);

  const [showPreview, setShowPreview] = useState(true);

  const cameraStatus = useCameraStatus(camera);

  const { selection, history, lastResult, announcement, handleCommand, clearHistory } = useMovementControl(adapter);
  const onCommand = useCallback(
    (event: CommandEvent) => {
      if (!eegEnabled || !isBlockedInEegMode(event, camera.id)) handleCommand(event);
    },
    [camera, eegEnabled, handleCommand],
  );

  useEffect(
    () => connectProviders([camera, keyboard, manual, eeg], onCommand),
    [camera, keyboard, manual, eeg, onCommand],
  );

  useEffect(() => {
    void keyboard.start();
    return () => keyboard.stop();
  }, [keyboard]);

  useEffect(() => {
    saveEegEnabled(eegEnabled);
    if (!eegEnabled) return;
    void eeg.start();
    return () => eeg.stop();
  }, [eeg, eegEnabled]);

  useEffect(() => {
    void adapter.connect();
    return () => void adapter.disconnect();
  }, [adapter]);

  useEffect(() => saveOutput(output), [output]);

  useEffect(() => () => camera.dispose(), [camera]);

  useEffect(() => {
    camera.updateSettings(settings);
    saveSettings(settings);
  }, [camera, settings]);

  const confirmed = selection.confirmed ? MOVEMENTS.find((m) => m.id === selection.confirmed!.movementId) ?? null : null;
  const [outputLabel, outputTone] = describeOutput(adapter, connection);

  return (
    <div className="app">
      <header className="app-header">
        <h1>
          Robot<span>Manus</span>
        </h1>
        <StatusBar status={cameraStatus} outputLabel={outputLabel} outputTone={outputTone} />
      </header>

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      <main className="layout">
        <div className="col-main">
          <div className="selection-grid">
            <MovementCarousel
              movements={MOVEMENTS}
              index={selection.index}
              confirmedId={confirmed?.id ?? null}
              hint={controlHint(settings.controlScheme, eegEnabled)}
            />
            <ProsthesisPanel
              confirmed={confirmed}
              confirmedAt={selection.confirmed?.at ?? null}
              adapterName={adapter.name}
              simulated={adapter.simulated}
              connection={connection}
              lastResult={lastResult}
            />
          </div>
          <GestureStatus status={cameraStatus} />
          <HistoryPanel entries={history} onClear={clearHistory} />
        </div>
        <aside className="col-side">
          <CameraPanel provider={camera} status={cameraStatus} showPreview={showPreview} onTogglePreview={setShowPreview} />
          <EegPanel provider={eeg} enabled={eegEnabled} onChange={setEegEnabled} />
          <OutputPanel output={output} onChange={setOutput} connection={connection} />
          <TestControls onCommand={(c) => manual.trigger(c)} />
          <SettingsPanel settings={settings} onChange={setSettings} />
        </aside>
      </main>

      <footer className="app-footer muted small">
        Protótipo de pesquisa. Não use com a prótese no corpo.
      </footer>
    </div>
  );
}

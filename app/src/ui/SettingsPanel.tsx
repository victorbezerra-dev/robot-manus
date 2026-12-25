import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, sanitizeSettings, type ControlScheme, type GazeSource, type RecognitionSettings } from '../gesture/config';

type NumericKey = { [K in keyof RecognitionSettings]: RecognitionSettings[K] extends number ? K : never }[keyof RecognitionSettings];

type Scope = ControlScheme | 'both';

const TIMING_FIELDS: { key: NumericKey; label: string; help: string; scope: Scope }[] = [
  { key: 'winkMs', label: 'Piscadela (ms)', help: 'Tempo mínimo com um olho fechado para armar NEXT/PREV.', scope: 'wink' },
  { key: 'confirmHoldMs', label: 'Olhos fechados para CONFIRM (ms)', help: 'Tempo mínimo com os dois olhos fechados.', scope: 'wink' },
  { key: 'lookRightMs', label: 'Olhar à direita (ms)', help: 'Tempo mínimo para armar o NEXT.', scope: 'gaze' },
  { key: 'closeMs', label: 'Olhos fechados (ms)', help: 'Tempo mínimo para armar o CONFIRM.', scope: 'gaze' },
  { key: 'returnTimeoutMs', label: 'Prazo de retorno (ms)', help: 'Após armar o NEXT, prazo para voltar ao centro.', scope: 'gaze' },
  { key: 'maxCloseMs', label: 'Fechamento máximo (ms)', help: 'Olho(s) fechado(s) por mais tempo cancela o gesto.', scope: 'both' },
  { key: 'neutralMs', label: 'Neutro para rearmar (ms)', help: 'Olhos abertos contínuos entre comandos.', scope: 'both' },
  { key: 'dropoutToleranceMs', label: 'Tolerância a ruído (ms)', help: 'Interrupções menores não quebram o gesto.', scope: 'both' },
];

const SENSITIVITY_FIELDS: { key: NumericKey; label: string; help: string; min: number; max: number; scope: Scope }[] = [
  { key: 'winkThreshold', label: 'Limiar "piscadela"', help: '1,0 = igual à piscadela calibrada. Menor = mais sensível.', min: 0.2, max: 1.2, scope: 'wink' },
  { key: 'gazeRightThreshold', label: 'Limiar "direita"', help: '1,0 = igual ao olhar à direita calibrado. Menor = mais sensível.', min: 0.2, max: 1.5, scope: 'gaze' },
  { key: 'gazeCenterThreshold', label: 'Faixa "centro"', help: 'Distância máxima do centro calibrado.', min: 0.05, max: 0.8, scope: 'gaze' },
  { key: 'gazeHysteresis', label: 'Histerese do olhar', help: 'Evita oscilação perto do limiar.', min: 0, max: 0.5, scope: 'gaze' },
  { key: 'eyesClosedThreshold', label: 'Limiar "fechado"', help: '1,0 = igual aos olhos fechados calibrados. Menor = mais sensível.', min: 0.2, max: 1.2, scope: 'both' },
  { key: 'eyesHysteresis', label: 'Histerese dos olhos', help: 'Evita oscilação perto do limiar.', min: 0, max: 0.5, scope: 'both' },
];

function NumberField({ value, onCommit, id }: { value: number; onCommit: (v: number) => void; id: string }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Number(draft.replace(',', '.'));
    if (Number.isFinite(n) && draft.trim() !== '') onCommit(n);
    else setDraft(String(value));
  };
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      step={50}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}

export function SettingsPanel({
  settings,
  onChange,
}: {
  settings: RecognitionSettings;
  onChange: (s: RecognitionSettings) => void;
}) {
  const set = (patch: Partial<RecognitionSettings>) => onChange(sanitizeSettings({ ...settings, ...patch }));
  const visible = (scope: Scope) => scope === 'both' || scope === settings.controlScheme;
  return (
    <section className="panel">
      <details>
        <summary className="panel-summary">
          <h2>Configurações</h2>
        </summary>
        <div className="field">
          <label htmlFor="s-controlScheme">Esquema de controle</label>
          <select
            id="s-controlScheme"
            value={settings.controlScheme}
            onChange={(e) => set({ controlScheme: e.target.value as ControlScheme })}
          >
            <option value="wink">Piscadela</option>
            <option value="gaze">Olhar lateral</option>
          </select>
        </div>

        <fieldset>
          <legend>Tempos</legend>
          {TIMING_FIELDS.filter((f) => visible(f.scope)).map((f) => (
            <div className="field" key={f.key}>
              <label htmlFor={`s-${f.key}`} title={f.help}>
                {f.label}
              </label>
              <NumberField id={`s-${f.key}`} value={settings[f.key]} onCommit={(v) => set({ [f.key]: v })} />
            </div>
          ))}
        </fieldset>
        <fieldset>
          <legend>Sensibilidade</legend>
          {settings.controlScheme === 'gaze' && (
            <div className="field">
              <label htmlFor="s-gazeSource">Fonte do olhar horizontal</label>
              <select
                id="s-gazeSource"
                value={settings.gazeSource}
                onChange={(e) => set({ gazeSource: e.target.value as GazeSource })}
              >
                <option value="combined">Íris + blendshapes (média)</option>
                <option value="iris">Somente landmarks da íris</option>
                <option value="blendshapes">Somente eyeLookIn/eyeLookOut</option>
              </select>
            </div>
          )}
          {SENSITIVITY_FIELDS.filter((f) => visible(f.scope)).map((f) => (
            <div className="field" key={f.key}>
              <label htmlFor={`s-${f.key}`} title={f.help}>
                {f.label}: <strong>{settings[f.key].toFixed(2)}</strong>
              </label>
              <input
                id={`s-${f.key}`}
                type="range"
                min={f.min}
                max={f.max}
                step={0.05}
                value={settings[f.key]}
                onChange={(e) => set({ [f.key]: Number(e.target.value) })}
              />
            </div>
          ))}
        </fieldset>
        <button className="btn" onClick={() => onChange({ ...DEFAULT_SETTINGS, controlScheme: settings.controlScheme })}>
          Restaurar padrões
        </button>
      </details>
    </section>
  );
}

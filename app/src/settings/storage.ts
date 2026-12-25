import { isCalibration, type Calibration } from '../gesture/calibration';
import { sanitizeSettings, type RecognitionSettings } from '../gesture/config';

const SETTINGS_KEY = 'robotmanus.settings.v1';
const CALIBRATION_KEY = 'robotmanus.calibration.v1';
const OUTPUT_KEY = 'robotmanus.output.v1';
const EEG_KEY = 'robotmanus.eeg.v1';

export interface OutputSettings {
  kind: 'simulated' | 'raspberry';
  url: string;
}

export const DEFAULT_OUTPUT: OutputSettings = { kind: 'simulated', url: 'ws://10.12.194.1:8765' };

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export const loadSettings = (): RecognitionSettings => sanitizeSettings(read(SETTINGS_KEY) as Partial<RecognitionSettings>);
export const saveSettings = (s: RecognitionSettings) => write(SETTINGS_KEY, s);

export function loadCalibration(): Calibration | null {
  const c = read(CALIBRATION_KEY);
  return isCalibration(c) ? c : null;
}
export const saveCalibration = (c: Calibration | null) => write(CALIBRATION_KEY, c);

export function loadOutput(): OutputSettings {
  const o = read(OUTPUT_KEY) as Partial<OutputSettings> | null;
  return {
    kind: o?.kind === 'raspberry' ? 'raspberry' : 'simulated',
    url: typeof o?.url === 'string' && o.url.trim() ? o.url : DEFAULT_OUTPUT.url,
  };
}
export const saveOutput = (o: OutputSettings) => write(OUTPUT_KEY, o);

export const loadEegEnabled = (): boolean => read(EEG_KEY) === true;
export const saveEegEnabled = (enabled: boolean) => write(EEG_KEY, enabled);

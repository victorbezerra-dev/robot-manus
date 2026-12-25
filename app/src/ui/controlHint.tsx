import type { ControlScheme } from '../gesture/config';

export function controlHint(scheme: ControlScheme, eegEnabled: boolean) {
  if (scheme === 'gaze') {
    return (
      <>
        <strong>NEXT</strong>: olhe à direita e volte · <strong>CONFIRM</strong>: feche os olhos{' '}
        {eegEnabled ? 'até o bipe' : 'por 1 s'}
      </>
    );
  }
  return (
    <>
      <strong>NEXT</strong>: olho direito · <strong>PREV</strong>: olho esquerdo · <strong>CONFIRM</strong>: dois olhos{' '}
      {eegEnabled ? 'até o bipe' : 'por 1 s'}
    </>
  );
}

import { useCallback, useSyncExternalStore } from 'react';
import type { CameraEyeProvider, CameraProviderStatus } from '../vision/CameraEyeProvider';

export function useCameraStatus(provider: CameraEyeProvider): CameraProviderStatus {
  const subscribe = useCallback((cb: () => void) => provider.subscribeStatus(cb), [provider]);
  return useSyncExternalStore(subscribe, () => provider.getStatus());
}

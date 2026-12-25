import { useCallback, useSyncExternalStore } from 'react';
import type { ConnectionState, ProsthesisAdapter } from '../output/ProsthesisAdapter';

export function useAdapterConnection(adapter: ProsthesisAdapter): ConnectionState {
  const subscribe = useCallback((cb: () => void) => adapter.subscribeConnection(cb), [adapter]);
  return useSyncExternalStore(subscribe, () => adapter.getConnection());
}

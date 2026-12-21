import { useNetworkState } from 'expo-network';

/**
 * Conectividad aproximada del dispositivo. Mientras el estado nativo aún no
 * ha llegado (campos undefined) se asume online para no mostrar un aviso falso.
 */
export function useIsOnline(): boolean {
  const state = useNetworkState();
  return state.isConnected !== false && state.isInternetReachable !== false;
}

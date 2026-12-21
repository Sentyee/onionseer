import { getNetworkStateAsync } from 'expo-network';

/**
 * Comprueba de forma puntual si el dispositivo tiene red. Ante cualquier error
 * de la API nativa asume que sí, para no bloquear la app por una suposición.
 */
export async function isOnlineNow(): Promise<boolean> {
  try {
    const state = await getNetworkStateAsync();
    return state.isConnected !== false && state.isInternetReachable !== false;
  } catch {
    return true;
  }
}

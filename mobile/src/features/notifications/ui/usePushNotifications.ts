import { useEffect } from 'react';

import { useIsOnline } from '@/src/core/network/useIsOnline';
import { getPushNotificationService } from '@/src/services';

/**
 * Registra el token FCM al entrar en la parte autenticada, al recuperar la red y
 * cuando FCM renueva el token. Si el permiso está denegado o falta configuración
 * FCM no hace nada y la app sigue funcionando.
 */
export function usePushNotifications(): void {
  const isOnline = useIsOnline();

  useEffect(() => {
    void getPushNotificationService()
      .syncRegistration()
      .catch(() => {
        // Se reintentará al recuperar la red o en el próximo arranque de sesión.
      });
  }, [isOnline]);

  useEffect(() => {
    const subscription = getPushNotificationService().addTokenRefreshListener();
    return () => subscription.remove();
  }, []);
}

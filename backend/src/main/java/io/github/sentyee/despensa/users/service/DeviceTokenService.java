package io.github.sentyee.despensa.users.service;

import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.users.repository.DeviceTokenRepository;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Alta y baja de tokens FCM del usuario autenticado. Ambas operaciones son idempotentes y solo
 * afectan al usuario que llama: el token se asocia a su cuenta y no se toca el de otros usuarios.
 */
@Service
@Transactional
public class DeviceTokenService {

  private final DeviceTokenRepository deviceTokenRepository;
  private final DatabaseClock clock;

  public DeviceTokenService(DeviceTokenRepository deviceTokenRepository, DatabaseClock clock) {
    this.deviceTokenRepository = deviceTokenRepository;
    this.clock = clock;
  }

  public void register(UUID userId, String fcmToken) {
    Instant now = clock.now();
    deviceTokenRepository.upsert(userId, fcmToken.trim(), now);
  }

  public void unregister(UUID userId, String fcmToken) {
    deviceTokenRepository.deleteByUserIdAndFcmToken(userId, fcmToken.trim());
  }
}

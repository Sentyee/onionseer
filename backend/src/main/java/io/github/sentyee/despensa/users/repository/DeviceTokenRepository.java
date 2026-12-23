package io.github.sentyee.despensa.users.repository;

import io.github.sentyee.despensa.users.domain.DeviceToken;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DeviceTokenRepository extends JpaRepository<DeviceToken, UUID> {

  Optional<DeviceToken> findByUserIdAndFcmToken(UUID userId, String fcmToken);

  java.util.List<DeviceToken> findAllByUserId(UUID userId);

  /**
   * Upsert atómico por (user_id, fcm_token): actualiza last_seen si el móvil ya estaba registrado
   * sin crear duplicados aunque dos peticiones lleguen a la vez.
   */
  @Modifying
  @Query(
      value =
          """
          INSERT INTO device_tokens (id, user_id, fcm_token, last_seen, created_at)
          VALUES (gen_random_uuid(), :userId, :fcmToken, :now, :now)
          ON CONFLICT (user_id, fcm_token)
          DO UPDATE SET last_seen = EXCLUDED.last_seen
          """,
      nativeQuery = true)
  int upsert(
      @Param("userId") UUID userId, @Param("fcmToken") String fcmToken, @Param("now") Instant now);

  @Modifying
  @Query("delete from DeviceToken d where d.userId = :userId and d.fcmToken = :fcmToken")
  int deleteByUserIdAndFcmToken(@Param("userId") UUID userId, @Param("fcmToken") String fcmToken);
}

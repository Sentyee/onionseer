package io.github.sentyee.despensa.users.repository;

import io.github.sentyee.despensa.users.domain.DeviceToken;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DeviceTokenRepository extends JpaRepository<DeviceToken, UUID> {

  Optional<DeviceToken> findByUserIdAndFcmToken(UUID userId, String fcmToken);

  List<DeviceToken> findAllByUserId(UUID userId);
}

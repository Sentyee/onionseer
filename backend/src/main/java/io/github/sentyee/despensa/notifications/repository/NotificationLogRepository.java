package io.github.sentyee.despensa.notifications.repository;

import io.github.sentyee.despensa.notifications.domain.NotificationKind;
import io.github.sentyee.despensa.notifications.domain.NotificationLog;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationLogRepository extends JpaRepository<NotificationLog, UUID> {

  boolean existsByUserIdAndHouseholdIdAndItemIdAndKindAndSentOn(
      UUID userId, UUID householdId, UUID itemId, NotificationKind kind, LocalDate sentOn);

  boolean existsByUserIdAndHouseholdIdAndItemIdIsNullAndKindAndSentOn(
      UUID userId, UUID householdId, NotificationKind kind, LocalDate sentOn);
}

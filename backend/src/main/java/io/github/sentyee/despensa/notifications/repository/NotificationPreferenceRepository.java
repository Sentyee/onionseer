package io.github.sentyee.despensa.notifications.repository;

import io.github.sentyee.despensa.notifications.domain.NotificationPreference;
import io.github.sentyee.despensa.notifications.domain.NotificationPreferenceId;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationPreferenceRepository
    extends JpaRepository<NotificationPreference, NotificationPreferenceId> {}

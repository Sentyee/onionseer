package io.github.sentyee.despensa.notifications.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Dispara el tick del job de notificaciones. El cron es configurable (por defecto cada 15 min) y se
 * puede desactivar con {@code notifications.job.cron=-}; la hora local de cada hogar decide si toca
 * enviar alertas o resúmenes.
 */
@Component
public class NotificationScheduler {

  private final NotificationJobService jobService;

  public NotificationScheduler(NotificationJobService jobService) {
    this.jobService = jobService;
  }

  @Scheduled(cron = "${notifications.job.cron:0 */15 * * * *}")
  public void tick() {
    jobService.runScheduledTick();
  }
}

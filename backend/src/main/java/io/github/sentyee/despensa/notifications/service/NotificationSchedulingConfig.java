package io.github.sentyee.despensa.notifications.service;

import java.time.Clock;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Habilita el job programado del servidor y expone un reloj sustituible en tests. */
@Configuration
@EnableScheduling
public class NotificationSchedulingConfig {

  @Bean
  @ConditionalOnMissingBean
  public Clock notificationClock() {
    return Clock.systemUTC();
  }
}

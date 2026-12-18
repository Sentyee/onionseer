package io.github.sentyee.despensa.households.repository;

import java.time.Instant;
import java.util.UUID;

/**
 * Proyección de la consulta "mis hogares": datos del hogar junto con el rol del usuario que
 * consulta. {@code role} se lee como String para que la conversión a enum sea explícita en el
 * mapper.
 */
public interface HouseholdSummary {

  UUID getId();

  String getName();

  String getCurrency();

  String getTimezone();

  String getRole();

  Instant getCreatedAt();

  Instant getUpdatedAt();
}

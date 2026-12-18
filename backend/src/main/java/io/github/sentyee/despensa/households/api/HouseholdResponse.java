package io.github.sentyee.despensa.households.api;

import io.github.sentyee.despensa.households.domain.HouseholdRole;
import java.time.Instant;
import java.util.UUID;

/**
 * Hogar tal como lo ve el usuario que llama. {@code role} es el rol de ESE usuario en el hogar
 * (ADMIN o MEMBER), que es lo que la app necesita para saber qué acciones ofrecerle.
 */
public record HouseholdResponse(
    UUID id,
    String name,
    String currency,
    String timezone,
    HouseholdRole role,
    Instant createdAt,
    Instant updatedAt) {}

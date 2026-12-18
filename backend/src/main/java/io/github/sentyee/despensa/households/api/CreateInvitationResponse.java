package io.github.sentyee.despensa.households.api;

import java.time.Instant;
import java.util.UUID;

public record CreateInvitationResponse(
    UUID id, String code, Instant expiresAt, Instant createdAt) {}

package io.github.sentyee.despensa.users.api;

import java.time.Instant;
import java.util.UUID;

public record UserResponse(
    UUID id, String email, String displayName, String locale, Instant createdAt) {}

package io.github.sentyee.despensa.households.api;

import io.github.sentyee.despensa.households.domain.HouseholdRole;
import java.time.Instant;
import java.util.UUID;

public record MemberResponse(
    UUID userId, String email, String displayName, HouseholdRole role, Instant joinedAt) {}

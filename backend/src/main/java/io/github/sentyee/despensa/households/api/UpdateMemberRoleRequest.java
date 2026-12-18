package io.github.sentyee.despensa.households.api;

import io.github.sentyee.despensa.households.domain.HouseholdRole;
import jakarta.validation.constraints.NotNull;

public record UpdateMemberRoleRequest(@NotNull HouseholdRole role) {}

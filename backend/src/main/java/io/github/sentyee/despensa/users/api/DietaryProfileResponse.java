package io.github.sentyee.despensa.users.api;

import java.time.Instant;
import java.util.List;

public record DietaryProfileResponse(String dietType, List<String> allergies, Instant updatedAt) {}

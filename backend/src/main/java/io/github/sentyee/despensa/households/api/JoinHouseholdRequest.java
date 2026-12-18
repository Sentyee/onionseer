package io.github.sentyee.despensa.households.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** El servicio normaliza el código (trim + mayúsculas) antes de buscarlo. */
public record JoinHouseholdRequest(@NotBlank @Size(max = 32) String code) {}

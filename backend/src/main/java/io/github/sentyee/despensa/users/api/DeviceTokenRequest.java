package io.github.sentyee.despensa.users.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Token FCM de un móvil para el usuario autenticado (POST/DELETE /users/me/devices). */
public record DeviceTokenRequest(@NotBlank @Size(max = 512) String fcmToken) {}

package io.github.sentyee.despensa.receipts.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** Envío del texto OCR de un ticket. El UUID lo genera la app y hace idempotente el POST. */
public record CreateReceiptRequest(@NotNull UUID id, @NotBlank @Size(max = 20000) String rawText) {}

package io.github.sentyee.despensa.receipts.api;

import java.time.Instant;
import java.util.UUID;

public record StoreResponse(UUID id, String name, Instant createdAt) {}

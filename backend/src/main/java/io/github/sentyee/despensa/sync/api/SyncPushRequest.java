package io.github.sentyee.despensa.sync.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

public record SyncPushRequest(@NotNull @Valid List<@Valid SyncChangeRequest> changes) {}

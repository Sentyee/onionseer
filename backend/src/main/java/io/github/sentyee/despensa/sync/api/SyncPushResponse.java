package io.github.sentyee.despensa.sync.api;

import java.util.List;

/** Resultados del push en el mismo orden en que llegaron los cambios. */
public record SyncPushResponse(List<SyncResult> results) {}

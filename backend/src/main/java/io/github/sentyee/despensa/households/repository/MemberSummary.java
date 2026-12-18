package io.github.sentyee.despensa.households.repository;

import java.time.Instant;
import java.util.UUID;

/**
 * Proyección del listado de miembros. La consulta es SQL nativo sobre household_members + users
 * para que el módulo households no tenga que importar entidades de users.
 */
public interface MemberSummary {

  UUID getUserId();

  String getEmail();

  String getDisplayName();

  String getRole();

  Instant getJoinedAt();
}

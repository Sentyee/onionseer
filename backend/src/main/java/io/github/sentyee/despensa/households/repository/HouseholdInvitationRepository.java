package io.github.sentyee.despensa.households.repository;

import io.github.sentyee.despensa.households.domain.HouseholdInvitation;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HouseholdInvitationRepository extends JpaRepository<HouseholdInvitation, UUID> {

  Optional<HouseholdInvitation> findByCode(String code);

  boolean existsByCode(String code);

  long countByHouseholdId(UUID householdId);

  /**
   * Consume la invitación de forma atómica: un único UPDATE condicional. PostgreSQL bloquea la fila
   * y reevalúa el WHERE sobre la versión confirmada, así que si dos peticiones llegan a la vez,
   * solo una actualiza 1 fila y la otra obtiene 0 (inválida/caducada/usada). El consumo y el alta
   * de la membresía van en la misma transacción: si el alta falla, el rollback deja el código sin
   * usar.
   */
  @Modifying
  @Query(
      "update HouseholdInvitation i set i.usedAt = :now, i.usedBy = :userId "
          + "where i.code = :code and i.usedAt is null and i.expiresAt > :now")
  int claim(@Param("code") String code, @Param("userId") UUID userId, @Param("now") Instant now);
}

package io.github.sentyee.despensa.households.repository;

import io.github.sentyee.despensa.households.domain.Household;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HouseholdRepository extends JpaRepository<Household, UUID> {

  /**
   * Bloquea la fila del hogar hasta que termine la transacción. Se usa en las mutaciones que
   * dependen de que el hogar conserve al menos un ADMIN: sin este lock, dos admins podrían
   * degradarse o salir a la vez y dejar el hogar sin ninguno.
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select h from Household h where h.id = :id")
  Optional<Household> findByIdForUpdate(@Param("id") UUID id);
}

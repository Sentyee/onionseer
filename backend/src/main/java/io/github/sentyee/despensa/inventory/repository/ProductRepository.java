package io.github.sentyee.despensa.inventory.repository;

import io.github.sentyee.despensa.inventory.domain.Product;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProductRepository extends JpaRepository<Product, UUID> {

  Page<Product> findByHouseholdIdAndDeletedAtIsNull(UUID householdId, Pageable pageable);

  Page<Product> findByHouseholdIdAndDeletedAtIsNullAndNameContainingIgnoreCase(
      UUID householdId, String name, Pageable pageable);

  List<Product> findByHouseholdId(UUID householdId);

  List<Product> findByHouseholdIdAndUpdatedAtGreaterThanEqual(UUID householdId, Instant updatedAt);

  /** Productos por ids dentro del hogar, incluidos los borrados lógicamente (historial). */
  @Query("select p from Product p where p.householdId = :householdId and p.id in :ids")
  List<Product> findByHouseholdIdAndIdIn(
      @Param("householdId") UUID householdId, @Param("ids") Collection<UUID> ids);

  /** Productos activos y prioritarios del hogar, para recalcular los automáticos de la compra. */
  @Query(
      "select p from Product p"
          + " where p.householdId = :householdId and p.deletedAt is null and p.priority = true")
  List<Product> findActivePriorityByHouseholdId(@Param("householdId") UUID householdId);

  Optional<Product> findByIdAndHouseholdId(UUID id, UUID householdId);

  Optional<Product> findByIdAndHouseholdIdAndDeletedAtIsNull(UUID id, UUID householdId);

  /**
   * Bloquea el producto activo hasta el final de la transacción. Se usa al insertar un lote para
   * que no se cuele un lote nuevo mientras otro hilo está borrando el producto (que comprueba que
   * no queden lotes activos).
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query(
      "select p from Product p"
          + " where p.id = :id and p.householdId = :householdId and p.deletedAt is null")
  Optional<Product> findActiveForUpdate(
      @Param("id") UUID id, @Param("householdId") UUID householdId);
}

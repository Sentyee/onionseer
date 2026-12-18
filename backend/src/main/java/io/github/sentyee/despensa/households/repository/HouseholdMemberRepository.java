package io.github.sentyee.despensa.households.repository;

import io.github.sentyee.despensa.households.domain.HouseholdMember;
import io.github.sentyee.despensa.households.domain.HouseholdMemberId;
import io.github.sentyee.despensa.households.domain.HouseholdRole;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HouseholdMemberRepository
    extends JpaRepository<HouseholdMember, HouseholdMemberId> {

  /** Hogares del usuario con su rol, ordenados de forma estable para la paginación. */
  @Query(
      value =
          """
          SELECT h.id AS id, h.name AS name, h.currency AS currency, h.timezone AS timezone,
                 hm.role AS role, h.created_at AS "createdAt", h.updated_at AS "updatedAt"
          FROM household_members hm
          JOIN households h ON h.id = hm.household_id
          WHERE hm.user_id = :userId
          ORDER BY h.created_at, h.id
          """,
      countQuery =
          """
          SELECT count(*)
          FROM household_members hm
          JOIN households h ON h.id = hm.household_id
          WHERE hm.user_id = :userId
          """,
      nativeQuery = true)
  Page<HouseholdSummary> findHouseholdsForUser(@Param("userId") UUID userId, Pageable pageable);

  @Query(
      value =
          """
          SELECT u.id AS "userId", u.email AS email, u.display_name AS "displayName",
                 hm.role AS role, hm.joined_at AS "joinedAt"
          FROM household_members hm
          JOIN users u ON u.id = hm.user_id
          WHERE hm.household_id = :householdId
          ORDER BY hm.joined_at, u.id
          """,
      countQuery = "SELECT count(*) FROM household_members hm WHERE hm.household_id = :householdId",
      nativeQuery = true)
  Page<MemberSummary> findMembers(@Param("householdId") UUID householdId, Pageable pageable);

  @Query(
      value =
          """
          SELECT u.id AS "userId", u.email AS email, u.display_name AS "displayName",
                 hm.role AS role, hm.joined_at AS "joinedAt"
          FROM household_members hm
          JOIN users u ON u.id = hm.user_id
          WHERE hm.household_id = :householdId AND hm.user_id = :userId
          """,
      nativeQuery = true)
  Optional<MemberSummary> findMember(
      @Param("householdId") UUID householdId, @Param("userId") UUID userId);

  @Query(
      "select hm.id.householdId from HouseholdMember hm "
          + "where hm.id.userId = :userId order by hm.id.householdId")
  List<UUID> findHouseholdIdsByUserId(@Param("userId") UUID userId);

  @Query("select count(hm) from HouseholdMember hm where hm.id.householdId = :householdId")
  long countByHouseholdId(@Param("householdId") UUID householdId);

  @Query(
      "select count(hm) from HouseholdMember hm "
          + "where hm.id.householdId = :householdId and hm.role = :role")
  long countByHouseholdIdAndRole(
      @Param("householdId") UUID householdId, @Param("role") HouseholdRole role);

  /**
   * Inserción tolerante a conflicto para el join. Si el usuario ya era miembro (por ejemplo, dos
   * joins simultáneos con códigos distintos del mismo hogar), devuelve 0 sin lanzar una excepción
   * de integridad, lo que permite lanzar una excepción de negocio y hacer rollback del consumo del
   * código limpiamente.
   */
  @Modifying
  @Query(
      value =
          """
          INSERT INTO household_members (household_id, user_id, role, joined_at)
          VALUES (:householdId, :userId, 'MEMBER', :joinedAt)
          ON CONFLICT (household_id, user_id) DO NOTHING
          """,
      nativeQuery = true)
  int insertMemberIfAbsent(
      @Param("householdId") UUID householdId,
      @Param("userId") UUID userId,
      @Param("joinedAt") Instant joinedAt);
}

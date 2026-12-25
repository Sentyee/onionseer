package io.github.sentyee.despensa.households.service;

import io.github.sentyee.despensa.common.domain.ForbiddenOperationException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.households.domain.Household;
import io.github.sentyee.despensa.households.domain.HouseholdMember;
import io.github.sentyee.despensa.households.domain.HouseholdMemberId;
import io.github.sentyee.despensa.households.domain.HouseholdRole;
import io.github.sentyee.despensa.households.repository.HouseholdMemberRepository;
import io.github.sentyee.despensa.households.repository.HouseholdRepository;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Único punto de entrada para comprobar pertenencia y rol dentro de un hogar.
 *
 * <p>Regla de oro: un no-miembro recibe 404 ({@link ResourceNotFoundException}) aunque la acción
 * requiera ser ADMIN; solo un miembro con rol insuficiente recibe 403 ({@link
 * ForbiddenOperationException}). Así no se revela si un hogar ajeno existe.
 *
 * <p>Los métodos {@code lockAs*} bloquean la fila del hogar (SELECT ... FOR UPDATE) antes de
 * decidir operaciones que dependen de cuántos ADMIN quedan, para que dos peticiones simultáneas no
 * puedan dejar el hogar con cero administradores.
 */
@Component
public class HouseholdAccess {

  private final HouseholdRepository householdRepository;
  private final HouseholdMemberRepository memberRepository;

  public HouseholdAccess(
      HouseholdRepository householdRepository, HouseholdMemberRepository memberRepository) {
    this.householdRepository = householdRepository;
    this.memberRepository = memberRepository;
  }

  public HouseholdMember requireMember(UUID householdId, UUID userId) {
    return memberRepository
        .findById(new HouseholdMemberId(householdId, userId))
        .orElseThrow(ResourceNotFoundException::new);
  }

  /** Comprueba pertenencia y devuelve el hogar para leer su zona horaria u otros ajustes. */
  public Household requireMemberHousehold(UUID householdId, UUID userId) {
    requireMember(householdId, userId);
    return householdRepository.findById(householdId).orElseThrow(ResourceNotFoundException::new);
  }

  public HouseholdMember requireAdmin(UUID householdId, UUID userId) {
    HouseholdMember member = requireMember(householdId, userId);
    if (member.getRole() != HouseholdRole.ADMIN) {
      throw new ForbiddenOperationException();
    }
    return member;
  }

  public HouseholdMember lockAsMember(UUID householdId, UUID userId) {
    HouseholdMemberId id = new HouseholdMemberId(householdId, userId);
    if (!memberRepository.existsById(id)) {
      throw new ResourceNotFoundException();
    }
    householdRepository.findByIdForUpdate(householdId).orElseThrow(ResourceNotFoundException::new);
    return memberRepository.findById(id).orElseThrow(ResourceNotFoundException::new);
  }

  public HouseholdMember lockAsAdmin(UUID householdId, UUID userId) {
    HouseholdMember member = lockAsMember(householdId, userId);
    if (member.getRole() != HouseholdRole.ADMIN) {
      throw new ForbiddenOperationException();
    }
    return member;
  }
}

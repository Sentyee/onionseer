package io.github.sentyee.despensa.households.service;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.domain.ForbiddenOperationException;
import io.github.sentyee.despensa.common.domain.InvalidTimezoneException;
import io.github.sentyee.despensa.common.domain.LastAdminException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.households.api.CreateHouseholdRequest;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.households.api.MemberResponse;
import io.github.sentyee.despensa.households.api.UpdateHouseholdRequest;
import io.github.sentyee.despensa.households.domain.Household;
import io.github.sentyee.despensa.households.domain.HouseholdMember;
import io.github.sentyee.despensa.households.domain.HouseholdMemberId;
import io.github.sentyee.despensa.households.domain.HouseholdRole;
import io.github.sentyee.despensa.households.mapper.HouseholdMapper;
import io.github.sentyee.despensa.households.repository.HouseholdMemberRepository;
import io.github.sentyee.despensa.households.repository.HouseholdRepository;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Casos de uso de hogares, miembros y roles. Toda operación recibe el userId del llamante y pasa
 * antes por {@link HouseholdAccess}: la pertenencia y el rol se comprueban aquí, no en el
 * controlador, para que cualquier futuro endpoint que use este servicio herede la protección.
 */
@Service
@Transactional
public class HouseholdService {

  private static final String DEFAULT_CURRENCY = "EUR";
  private static final String DEFAULT_TIMEZONE = "Europe/Madrid";

  private final HouseholdRepository householdRepository;
  private final HouseholdMemberRepository memberRepository;
  private final HouseholdAccess access;
  private final HouseholdMapper mapper;

  public HouseholdService(
      HouseholdRepository householdRepository,
      HouseholdMemberRepository memberRepository,
      HouseholdAccess access,
      HouseholdMapper mapper) {
    this.householdRepository = householdRepository;
    this.memberRepository = memberRepository;
    this.access = access;
    this.mapper = mapper;
  }

  public HouseholdResponse create(UUID userId, CreateHouseholdRequest request) {
    String timezone = request.timezone() == null ? DEFAULT_TIMEZONE : request.timezone();
    validateTimezone(timezone);
    Household household =
        householdRepository.save(
            new Household(
                request.name().trim(),
                request.currency() == null ? DEFAULT_CURRENCY : request.currency(),
                timezone));
    memberRepository.save(
        new HouseholdMember(
            new HouseholdMemberId(household.getId(), userId), HouseholdRole.ADMIN, Instant.now()));
    return mapper.toResponse(household, HouseholdRole.ADMIN);
  }

  @Transactional(readOnly = true)
  public PagedResponse<HouseholdResponse> listForUser(UUID userId, Pageable pageable) {
    return PagedResponse.of(
        memberRepository.findHouseholdsForUser(userId, pageable).map(mapper::toResponse));
  }

  @Transactional(readOnly = true)
  public HouseholdResponse get(UUID householdId, UUID userId) {
    HouseholdMember member = access.requireMember(householdId, userId);
    Household household =
        householdRepository.findById(householdId).orElseThrow(ResourceNotFoundException::new);
    return mapper.toResponse(household, member.getRole());
  }

  public HouseholdResponse update(UUID householdId, UUID userId, UpdateHouseholdRequest request) {
    HouseholdMember actor = access.lockAsAdmin(householdId, userId);
    Household household =
        householdRepository.findById(householdId).orElseThrow(ResourceNotFoundException::new);

    String name = household.getName();
    String currency = household.getCurrency();
    String timezone = household.getTimezone();
    boolean changed = false;
    if (request.name() != null) {
      name = request.name().trim();
      changed = true;
    }
    if (request.currency() != null) {
      currency = request.currency();
      changed = true;
    }
    if (request.timezone() != null) {
      validateTimezone(request.timezone());
      timezone = request.timezone();
      changed = true;
    }
    if (changed) {
      household.update(name, currency, timezone);
      householdRepository.save(household);
    }
    return mapper.toResponse(household, actor.getRole());
  }

  public void delete(UUID householdId, UUID userId) {
    access.lockAsAdmin(householdId, userId);
    Household household =
        householdRepository.findById(householdId).orElseThrow(ResourceNotFoundException::new);
    // Borrado físico: las FK ON DELETE CASCADE eliminan membresías e invitaciones del hogar.
    householdRepository.delete(household);
  }

  @Transactional(readOnly = true)
  public PagedResponse<MemberResponse> listMembers(
      UUID householdId, UUID userId, Pageable pageable) {
    access.requireMember(householdId, userId);
    return PagedResponse.of(
        memberRepository.findMembers(householdId, pageable).map(mapper::toResponse));
  }

  public MemberResponse changeRole(
      UUID householdId, UUID userId, UUID targetUserId, HouseholdRole newRole) {
    access.lockAsAdmin(householdId, userId);
    HouseholdMember target =
        memberRepository
            .findById(new HouseholdMemberId(householdId, targetUserId))
            .orElseThrow(ResourceNotFoundException::new);
    if (target.getRole() == newRole) {
      return loadMember(householdId, targetUserId);
    }
    if (target.getRole() == HouseholdRole.ADMIN
        && newRole == HouseholdRole.MEMBER
        && memberRepository.countByHouseholdIdAndRole(householdId, HouseholdRole.ADMIN) <= 1) {
      throw new LastAdminException();
    }
    target.changeRole(newRole);
    memberRepository.saveAndFlush(target);
    return loadMember(householdId, targetUserId);
  }

  /**
   * Salir (cuando targetUserId == userId) o expulsar a otro (solo ADMIN). Nunca se permite que el
   * hogar se quede sin ADMIN; si el que sale es el único miembro y es admin, debe borrar el hogar
   * con DELETE /households/{hid} o su cuenta con DELETE /users/me.
   */
  public void removeMember(UUID householdId, UUID userId, UUID targetUserId) {
    HouseholdMember actor = access.lockAsMember(householdId, userId);
    if (!userId.equals(targetUserId) && actor.getRole() != HouseholdRole.ADMIN) {
      throw new ForbiddenOperationException();
    }
    HouseholdMember target =
        memberRepository
            .findById(new HouseholdMemberId(householdId, targetUserId))
            .orElseThrow(ResourceNotFoundException::new);
    if (target.getRole() == HouseholdRole.ADMIN
        && memberRepository.countByHouseholdIdAndRole(householdId, HouseholdRole.ADMIN) <= 1) {
      throw new LastAdminException();
    }
    memberRepository.delete(target);
  }

  /**
   * Desvincula al usuario de todos sus hogares antes de borrar su cuenta (lo llama
   * AccountDeletionService dentro de la misma transacción). Si es el único miembro de un hogar, el
   * hogar se borra; si es el único ADMIN de un hogar con más miembros, lanza 409 y el rollback
   * deshace todo lo anterior. Se bloquean los hogares en orden estable de id para evitar deadlocks.
   */
  public void detachUserForDeletion(UUID userId) {
    List<UUID> householdIds = memberRepository.findHouseholdIdsByUserId(userId);
    for (UUID householdId : householdIds) {
      Household household = householdRepository.findByIdForUpdate(householdId).orElse(null);
      if (household == null) {
        continue;
      }
      HouseholdMember membership =
          memberRepository.findById(new HouseholdMemberId(householdId, userId)).orElse(null);
      if (membership == null) {
        continue;
      }
      if (memberRepository.countByHouseholdId(householdId) <= 1) {
        householdRepository.delete(household);
      } else if (membership.getRole() == HouseholdRole.ADMIN
          && memberRepository.countByHouseholdIdAndRole(householdId, HouseholdRole.ADMIN) <= 1) {
        throw new LastAdminException();
      } else {
        memberRepository.delete(membership);
      }
    }
  }

  private MemberResponse loadMember(UUID householdId, UUID userId) {
    return memberRepository
        .findMember(householdId, userId)
        .map(mapper::toResponse)
        .orElseThrow(ResourceNotFoundException::new);
  }

  private void validateTimezone(String timezone) {
    try {
      ZoneId.of(timezone);
    } catch (DateTimeException e) {
      throw new InvalidTimezoneException();
    }
  }
}

package io.github.sentyee.despensa.households.service;

import io.github.sentyee.despensa.common.domain.AlreadyMemberException;
import io.github.sentyee.despensa.common.domain.InvalidInvitationException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.households.api.CreateInvitationResponse;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.households.domain.Household;
import io.github.sentyee.despensa.households.domain.HouseholdInvitation;
import io.github.sentyee.despensa.households.domain.HouseholdMemberId;
import io.github.sentyee.despensa.households.domain.HouseholdRole;
import io.github.sentyee.despensa.households.mapper.HouseholdMapper;
import io.github.sentyee.despensa.households.repository.HouseholdInvitationRepository;
import io.github.sentyee.despensa.households.repository.HouseholdMemberRepository;
import io.github.sentyee.despensa.households.repository.HouseholdRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Invitaciones de un solo uso con caducidad y unión a un hogar mediante código. */
@Service
@Transactional
public class InvitationService {

  private final HouseholdAccess access;
  private final HouseholdRepository householdRepository;
  private final HouseholdMemberRepository memberRepository;
  private final HouseholdInvitationRepository invitationRepository;
  private final InvitationCodeGenerator codeGenerator;
  private final HouseholdMapper mapper;
  private final Duration invitationTtl;

  public InvitationService(
      HouseholdAccess access,
      HouseholdRepository householdRepository,
      HouseholdMemberRepository memberRepository,
      HouseholdInvitationRepository invitationRepository,
      InvitationCodeGenerator codeGenerator,
      HouseholdMapper mapper,
      @Value("${households.invitation-ttl-days}") long invitationTtlDays) {
    this.access = access;
    this.householdRepository = householdRepository;
    this.memberRepository = memberRepository;
    this.invitationRepository = invitationRepository;
    this.codeGenerator = codeGenerator;
    this.mapper = mapper;
    this.invitationTtl = Duration.ofDays(invitationTtlDays);
  }

  public CreateInvitationResponse create(UUID householdId, UUID userId) {
    access.lockAsAdmin(householdId, userId);
    String code;
    do {
      code = codeGenerator.generate();
    } while (invitationRepository.existsByCode(code));
    Instant now = Instant.now();
    HouseholdInvitation invitation =
        invitationRepository.save(
            new HouseholdInvitation(householdId, code, now.plus(invitationTtl), userId, now));
    return mapper.toResponse(invitation);
  }

  /**
   * Une al usuario al hogar de la invitación como MEMBER. El consumo del código es un UPDATE
   * condicional atómico: aunque dos usuarios envíen el mismo código a la vez, solo uno actualiza la
   * fila y el otro recibe la misma respuesta genérica que un código caducado. Si el usuario ya era
   * miembro se responde 409 sin consumir el código.
   */
  public HouseholdResponse join(UUID userId, String rawCode) {
    String code = rawCode == null ? "" : rawCode.trim().toUpperCase(Locale.ROOT);
    Instant now = Instant.now();
    HouseholdInvitation invitation =
        invitationRepository.findByCode(code).orElseThrow(InvalidInvitationException::new);
    if (invitation.getUsedAt() != null || !invitation.getExpiresAt().isAfter(now)) {
      throw new InvalidInvitationException();
    }
    HouseholdMemberId membershipId = new HouseholdMemberId(invitation.getHouseholdId(), userId);
    if (memberRepository.existsById(membershipId)) {
      throw new AlreadyMemberException();
    }
    // Bloquea la fila del hogar para serializar el alta con un borrado concurrente del hogar y
    // evitar que el código quede consumido en un hogar que está desapareciendo.
    householdRepository
        .findByIdForUpdate(invitation.getHouseholdId())
        .orElseThrow(ResourceNotFoundException::new);
    int claimed = invitationRepository.claim(code, userId, now);
    if (claimed != 1) {
      throw new InvalidInvitationException();
    }
    int inserted = memberRepository.insertMemberIfAbsent(invitation.getHouseholdId(), userId, now);
    if (inserted != 1) {
      // Carrera entre dos códigos distintos del mismo hogar para el mismo usuario: el rollback
      // deshace el claim de este código para que no se queme sin haber unido al usuario.
      throw new AlreadyMemberException();
    }
    Household household =
        householdRepository
            .findById(invitation.getHouseholdId())
            .orElseThrow(ResourceNotFoundException::new);
    return mapper.toResponse(household, HouseholdRole.MEMBER);
  }
}

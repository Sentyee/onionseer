package io.github.sentyee.despensa.households.mapper;

import io.github.sentyee.despensa.households.api.CreateInvitationResponse;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.households.api.MemberResponse;
import io.github.sentyee.despensa.households.domain.Household;
import io.github.sentyee.despensa.households.domain.HouseholdInvitation;
import io.github.sentyee.despensa.households.domain.HouseholdRole;
import io.github.sentyee.despensa.households.repository.HouseholdSummary;
import io.github.sentyee.despensa.households.repository.MemberSummary;
import org.springframework.stereotype.Component;

/** Traduce entidades y proyecciones del módulo households a los DTO de su API. */
@Component
public class HouseholdMapper {

  public HouseholdResponse toResponse(Household household, HouseholdRole role) {
    return new HouseholdResponse(
        household.getId(),
        household.getName(),
        household.getCurrency(),
        household.getTimezone(),
        role,
        household.getCreatedAt(),
        household.getUpdatedAt());
  }

  public HouseholdResponse toResponse(HouseholdSummary summary) {
    return new HouseholdResponse(
        summary.getId(),
        summary.getName(),
        summary.getCurrency(),
        summary.getTimezone(),
        HouseholdRole.valueOf(summary.getRole()),
        summary.getCreatedAt(),
        summary.getUpdatedAt());
  }

  public MemberResponse toResponse(MemberSummary summary) {
    return new MemberResponse(
        summary.getUserId(),
        summary.getEmail(),
        summary.getDisplayName(),
        HouseholdRole.valueOf(summary.getRole()),
        summary.getJoinedAt());
  }

  public CreateInvitationResponse toResponse(HouseholdInvitation invitation) {
    return new CreateInvitationResponse(
        invitation.getId(),
        invitation.getCode(),
        invitation.getExpiresAt(),
        invitation.getCreatedAt());
  }
}

package io.github.sentyee.despensa.households.api;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.households.service.HouseholdService;
import io.github.sentyee.despensa.households.service.InvitationService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/households")
public class HouseholdController {

  private static final int MAX_PAGE_SIZE = 100;

  private final HouseholdService householdService;
  private final InvitationService invitationService;
  private final CurrentUser currentUser;

  public HouseholdController(
      HouseholdService householdService,
      InvitationService invitationService,
      CurrentUser currentUser) {
    this.householdService = householdService;
    this.invitationService = invitationService;
    this.currentUser = currentUser;
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  public HouseholdResponse create(@Valid @RequestBody CreateHouseholdRequest request) {
    return householdService.create(currentUser.id(), request);
  }

  @GetMapping
  public PagedResponse<HouseholdResponse> list(
      @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
    return householdService.listForUser(currentUser.id(), pageRequest(page, size));
  }

  @PostMapping("/join")
  public HouseholdResponse join(@Valid @RequestBody JoinHouseholdRequest request) {
    return invitationService.join(currentUser.id(), request.code());
  }

  @GetMapping("/{householdId}")
  public HouseholdResponse get(@PathVariable UUID householdId) {
    return householdService.get(householdId, currentUser.id());
  }

  @PatchMapping("/{householdId}")
  public HouseholdResponse update(
      @PathVariable UUID householdId, @Valid @RequestBody UpdateHouseholdRequest request) {
    return householdService.update(householdId, currentUser.id(), request);
  }

  @DeleteMapping("/{householdId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@PathVariable UUID householdId) {
    householdService.delete(householdId, currentUser.id());
  }

  @GetMapping("/{householdId}/members")
  public PagedResponse<MemberResponse> listMembers(
      @PathVariable UUID householdId,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return householdService.listMembers(householdId, currentUser.id(), pageRequest(page, size));
  }

  @PatchMapping("/{householdId}/members/{userId}")
  public MemberResponse changeRole(
      @PathVariable UUID householdId,
      @PathVariable UUID userId,
      @Valid @RequestBody UpdateMemberRoleRequest request) {
    return householdService.changeRole(householdId, currentUser.id(), userId, request.role());
  }

  @DeleteMapping("/{householdId}/members/{userId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void removeMember(@PathVariable UUID householdId, @PathVariable UUID userId) {
    householdService.removeMember(householdId, currentUser.id(), userId);
  }

  @PostMapping("/{householdId}/invitations")
  @ResponseStatus(HttpStatus.CREATED)
  public CreateInvitationResponse createInvitation(@PathVariable UUID householdId) {
    return invitationService.create(householdId, currentUser.id());
  }

  private PageRequest pageRequest(int page, int size) {
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
    return PageRequest.of(safePage, safeSize);
  }
}

package io.github.sentyee.despensa.households.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.households.domain.HouseholdMemberId;
import io.github.sentyee.despensa.support.IntegrationTestSupport;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;

class InvitationIntegrationTest extends IntegrationTestSupport {

  @Test
  void adminCreatesSingleUseInvitationWithExpiryAndOthersCannot() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addMember(ana, hogar.id(), beto);
    UserSession carla = registerUser();

    Instant before = Instant.now();
    CreateInvitationResponse invitation = createInvitation(ana, hogar.id());
    Instant after = Instant.now();

    assertThat(invitation.code()).matches("[A-HJ-NP-Z2-9]{10}");
    assertThat(invitation.createdAt()).isBetween(before.minusSeconds(1), after.plusSeconds(1));
    assertThat(invitation.expiresAt())
        .isAfter(before.plusSeconds(6 * 24 * 3600))
        .isBefore(after.plusSeconds(8 * 24 * 3600));
    assertThat(invitationRepository.findByCode(invitation.code())).isPresent();

    // Un MEMBER no puede invitar (403); un usuario de otro hogar ni siquiera ve el hogar (404).
    mockMvc
        .perform(
            post("/api/v1/households/{hid}/invitations", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(
            post("/api/v1/households/{hid}/invitations", hogar.id())
                .header("Authorization", bearer(carla.accessToken())))
        .andExpect(status().isNotFound());
    // 1 invitación consumida al unir a Beto + 1 nueva de Ana; los intentos fallidos no crearon más.
    assertThat(invitationRepository.countByHouseholdId(hogar.id())).isEqualTo(2);
  }

  @Test
  void joinNormalizesCodeAddsMemberAndCannotBeReused() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    CreateInvitationResponse invitation = createInvitation(ana, hogar.id());
    UserSession beto = registerUser();

    MvcResult joined =
        joinRequest(beto, "  " + invitation.code().toLowerCase() + "  ")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(hogar.id().toString()))
            .andExpect(jsonPath("$.role").value("MEMBER"))
            .andReturn();
    assertThat(parse(joined, HouseholdResponse.class).id()).isEqualTo(hogar.id());

    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk());
    mockMvc
        .perform(get("/api/v1/households").header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1));

    var used = invitationRepository.findByCode(invitation.code()).orElseThrow();
    assertThat(used.getUsedAt()).isNotNull();
    assertThat(used.getUsedBy()).isEqualTo(beto.id());

    // Segunda persona con el mismo código: 400 y no entra.
    UserSession carla = registerUser();
    joinRequest(carla, invitation.code())
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400));
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(carla.accessToken())))
        .andExpect(status().isNotFound());
    assertThat(householdMemberRepository.countByHouseholdId(hogar.id())).isEqualTo(2);
  }

  @Test
  void unknownAndExpiredCodesAreRejectedWithoutConsuming() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();

    joinRequest(beto, "XXXXXXXXXX").andExpect(status().isBadRequest());
    mockMvc
        .perform(
            post("/api/v1/households/join")
                .header("Authorization", bearer(beto.accessToken()))
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content("{\"code\":\"   \"}"))
        .andExpect(status().isBadRequest());

    CreateInvitationResponse expired = createInvitation(ana, hogar.id());
    jdbcTemplate.update(
        "UPDATE household_invitations SET expires_at = now() - interval '1 minute' WHERE code = ?",
        expired.code());

    joinRequest(beto, expired.code())
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400));
    var stored = invitationRepository.findByCode(expired.code()).orElseThrow();
    assertThat(stored.getUsedAt()).isNull();
    assertThat(stored.getUsedBy()).isNull();
    assertThat(householdMemberRepository.findById(new HouseholdMemberId(hogar.id(), beto.id())))
        .isEmpty();
  }

  @Test
  void alreadyMemberGetsConflictWithoutConsumingNewCode() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addMember(ana, hogar.id(), beto);

    CreateInvitationResponse second = createInvitation(ana, hogar.id());
    joinRequest(beto, second.code())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.status").value(409));

    var stillUnused = invitationRepository.findByCode(second.code()).orElseThrow();
    assertThat(stillUnused.getUsedAt()).isNull();
    assertThat(stillUnused.getUsedBy()).isNull();

    // El código sigue sirviendo para otra persona.
    UserSession carla = registerUser();
    joinHousehold(carla, second.code());
    assertThat(householdMemberRepository.countByHouseholdId(hogar.id())).isEqualTo(3);
  }

  @Test
  void concurrentJoinFromTwoUsersOnlyOneWins() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    CreateInvitationResponse invitation = createInvitation(ana, hogar.id());
    UserSession beto = registerUser();
    UserSession carla = registerUser();

    ExecutorService executor = Executors.newFixedThreadPool(2);
    try {
      CyclicBarrier barrier = new CyclicBarrier(2);
      Future<MvcResult> betoResult =
          executor.submit(
              () -> {
                barrier.await(10, TimeUnit.SECONDS);
                return joinRequest(beto, invitation.code()).andReturn();
              });
      Future<MvcResult> carlaResult =
          executor.submit(
              () -> {
                barrier.await(10, TimeUnit.SECONDS);
                return joinRequest(carla, invitation.code()).andReturn();
              });

      MvcResult first = betoResult.get(20, TimeUnit.SECONDS);
      MvcResult second = carlaResult.get(20, TimeUnit.SECONDS);

      List<Integer> statuses = new ArrayList<>();
      statuses.add(first.getResponse().getStatus());
      statuses.add(second.getResponse().getStatus());
      assertThat(statuses).containsExactlyInAnyOrder(200, 400);

      UserSession winner = first.getResponse().getStatus() == 200 ? beto : carla;
      UserSession loser = winner == beto ? carla : beto;

      mockMvc
          .perform(
              get("/api/v1/households/{hid}", hogar.id())
                  .header("Authorization", bearer(winner.accessToken())))
          .andExpect(status().isOk());
      mockMvc
          .perform(
              get("/api/v1/households/{hid}", hogar.id())
                  .header("Authorization", bearer(loser.accessToken())))
          .andExpect(status().isNotFound());

      assertThat(householdMemberRepository.countByHouseholdId(hogar.id())).isEqualTo(2);
      assertThat(householdMemberRepository.findById(new HouseholdMemberId(hogar.id(), winner.id())))
          .isPresent();
      assertThat(householdMemberRepository.findById(new HouseholdMemberId(hogar.id(), loser.id())))
          .isEmpty();
      var stored = invitationRepository.findByCode(invitation.code()).orElseThrow();
      assertThat(stored.getUsedAt()).isNotNull();
      assertThat(stored.getUsedBy()).isEqualTo(winner.id());
    } finally {
      executor.shutdownNow();
    }
  }

  @Test
  void concurrentClaimBlocksSecondJoinUntilFirstTransactionCommits() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    CreateInvitationResponse invitation = createInvitation(ana, hogar.id());
    UserSession beto = registerUser();

    TransactionTemplate tx = new TransactionTemplate(transactionManager);
    ExecutorService executor = Executors.newFixedThreadPool(1);
    try {
      Future<MvcResult> betoJoin =
          tx.execute(
              status -> {
                // Primera transacción reclama el código pero aún NO ha hecho commit.
                assertThat(invitationRepository.claim(invitation.code(), ana.id(), Instant.now()))
                    .isEqualTo(1);
                Future<MvcResult> future =
                    executor.submit(() -> joinRequest(beto, invitation.code()).andReturn());
                try {
                  // Beto ha leído la invitación como libre y se queda bloqueado en el UPDATE
                  // esperando el lock de la fila; no puede terminar antes del commit.
                  future.get(400, TimeUnit.MILLISECONDS);
                  throw new AssertionError(
                      "El join de Beto no debería terminar mientras la fila está bloqueada");
                } catch (TimeoutException blocked) {
                  // Esperado: sigue esperando el lock. Al volver de este lambda se hará commit.
                } catch (Exception e) {
                  throw new RuntimeException(e);
                }
                return future;
              });

      assertThat(betoJoin).isNotNull();
      MvcResult result = betoJoin.get(20, TimeUnit.SECONDS);
      assertThat(result.getResponse().getStatus()).isEqualTo(400);

      assertThat(householdMemberRepository.findById(new HouseholdMemberId(hogar.id(), beto.id())))
          .isEmpty();
      var stored = invitationRepository.findByCode(invitation.code()).orElseThrow();
      assertThat(stored.getUsedAt()).isNotNull();
      assertThat(stored.getUsedBy()).isEqualTo(ana.id());
    } finally {
      executor.shutdownNow();
    }
  }
}

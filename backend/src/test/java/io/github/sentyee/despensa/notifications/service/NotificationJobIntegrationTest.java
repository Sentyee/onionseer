package io.github.sentyee.despensa.notifications.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.notifications.client.PushMessage;
import io.github.sentyee.despensa.notifications.client.PushResult;
import io.github.sentyee.despensa.notifications.client.PushSender;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

class NotificationJobIntegrationTest extends InventoryTestSupport {

  private static final Instant MADRID_0900_SUMMER = Instant.parse("2026-06-15T07:00:00Z");

  @MockitoBean private PushSender pushSender;

  @Autowired private NotificationJobService jobService;

  private final List<PushMessage> sent = Collections.synchronizedList(new ArrayList<>());

  @BeforeEach
  void setUpSender() {
    sent.clear();
    doAnswer(
            invocation -> {
              sent.add(invocation.getArgument(0));
              return PushResult.SENT;
            })
        .when(pushSender)
        .send(any());
  }

  private List<PushMessage> messagesFor(String token) {
    synchronized (sent) {
      return sent.stream().filter(message -> message.token().equals(token)).toList();
    }
  }

  private void setLocale(UserSession session, String locale) throws Exception {
    mockMvc
        .perform(
            patch("/api/v1/users/me")
                .header("Authorization", bearer(session.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("locale", locale))))
        .andExpect(status().isOk());
  }

  private HouseholdResponse createHouseholdWithTimezone(
      UserSession admin, String name, String timezone) throws Exception {
    var result =
        mockMvc
            .perform(
                post("/api/v1/households")
                    .header("Authorization", bearer(admin.accessToken()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of("name", name, "timezone", timezone))))
            .andExpect(status().isCreated())
            .andReturn();
    return parse(result, HouseholdResponse.class);
  }

  private String prefsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/notification-preferences";
  }

  private void savePreferences(
      UserSession session, UUID householdId, int days, boolean dailySummary, String summaryTime)
      throws Exception {
    putJson(
            prefsUrl(householdId),
            session,
            Map.of(
                "daysBeforeDefault", days,
                "dailySummary", dailySummary,
                "summaryTime", summaryTime))
        .andExpect(status().isOk());
  }

  private void registerDevice(UserSession session, String token) throws Exception {
    postJson("/api/v1/users/me/devices", session, Map.of("fcmToken", token))
        .andExpect(status().isNoContent());
  }

  private UUID createItemWithExpiry(
      UserSession session, UUID householdId, UUID productId, String expiresOn) throws Exception {
    UUID itemId = UUID.randomUUID();
    Map<String, Object> body = new HashMap<>();
    body.put("productId", productId);
    body.put("kind", "INGREDIENT");
    body.put("quantity", 1);
    body.put("unit", "UNIT");
    body.put("location", "PANTRY");
    body.put("state", "SEALED");
    body.put("purchasedOn", "2026-01-01");
    body.put("expiresOn", expiresOn);
    body.put("expirySource", "USER");
    putJson(itemsUrl(householdId, itemId), session, body).andExpect(status().isOk());
    return itemId;
  }

  private int logCount(UUID userId, UUID householdId, String kind) {
    return jdbcTemplate.queryForObject(
        "select count(*) from notification_log where user_id = ? and household_id = ? and kind = ?",
        Integer.class,
        userId,
        householdId,
        kind);
  }

  private int tokenCount(UserSession session, String token) {
    return jdbcTemplate.queryForObject(
        "select count(*) from device_tokens where user_id = ? and fcm_token = ?",
        Integer.class,
        session.id(),
        token);
  }

  @Test
  void sendsAlertsToAllMembersRespectingThresholdAndDeduplicatesPerLocalDay() throws Exception {
    UserSession ana = registerUser();
    UserSession beto = registerUser();
    setLocale(beto, "en");
    HouseholdResponse casa = createHousehold(ana, "Casa");
    addAndReturnMember(ana, casa.id(), beto);
    String anaToken = "ana-" + UUID.randomUUID();
    String betoToken = "beto-" + UUID.randomUUID();
    registerDevice(ana, anaToken);
    registerDevice(beto, betoToken);
    savePreferences(ana, casa.id(), 5, false, "09:00");
    savePreferences(beto, casa.id(), 1, false, "09:00");

    ProductResponse leche = createProduct(ana, casa.id(), "Leche");
    ProductResponse pan = createProduct(ana, casa.id(), "Pan");
    ProductResponse arroz = createProduct(ana, casa.id(), "Arroz");
    ProductResponse manzana = createProduct(ana, casa.id(), "Manzana");
    ProductResponse yogur = createProduct(ana, casa.id(), "Yogur");

    UUID oneDay = createItemWithExpiry(ana, casa.id(), leche.id(), "2026-06-16");
    UUID anaOnly = createItemWithExpiry(ana, casa.id(), pan.id(), "2026-06-18");
    UUID far = createItemWithExpiry(ana, casa.id(), arroz.id(), "2026-06-25");
    UUID expired = createItemWithExpiry(ana, casa.id(), manzana.id(), "2026-06-14");
    UUID deleted = createItemWithExpiry(ana, casa.id(), yogur.id(), "2026-06-16");
    mockMvc
        .perform(
            delete(itemsUrl(casa.id(), deleted)).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());

    jobService.runTick(MADRID_0900_SUMMER);

    List<PushMessage> anaMessages = messagesFor(anaToken);
    List<PushMessage> betoMessages = messagesFor(betoToken);
    assertThat(anaMessages).hasSize(2);
    assertThat(anaMessages)
        .extracting(m -> m.data().get("itemId"))
        .containsExactlyInAnyOrder(oneDay.toString(), anaOnly.toString())
        .doesNotContain(far.toString(), expired.toString(), deleted.toString());
    assertThat(anaMessages)
        .allSatisfy(
            m -> {
              assertThat(m.title()).isEqualTo("Caducidad próxima");
              assertThat(m.data()).containsEntry("kind", "EXPIRING");
              assertThat(m.data()).containsEntry("householdId", casa.id().toString());
            });
    PushMessage anaOneDay =
        anaMessages.stream()
            .filter(m -> m.data().get("itemId").equals(oneDay.toString()))
            .findFirst()
            .orElseThrow();
    assertThat(anaOneDay.body()).isEqualTo("Leche caduca en 1 día (2026-06-16)");
    PushMessage anaThreeDays =
        anaMessages.stream()
            .filter(m -> m.data().get("itemId").equals(anaOnly.toString()))
            .findFirst()
            .orElseThrow();
    assertThat(anaThreeDays.body()).isEqualTo("Pan caduca en 3 días (2026-06-18)");

    assertThat(betoMessages).hasSize(1);
    assertThat(betoMessages.get(0).data().get("itemId")).isEqualTo(oneDay.toString());
    assertThat(betoMessages.get(0).title()).isEqualTo("Expiring soon");
    assertThat(betoMessages.get(0).body()).isEqualTo("Leche expires in 1 day (2026-06-16)");

    assertThat(logCount(ana.id(), casa.id(), "EXPIRING")).isEqualTo(2);
    assertThat(logCount(beto.id(), casa.id(), "EXPIRING")).isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from notification_log where item_id = ?", Integer.class, deleted))
        .isZero();

    // Repetir el mismo tick no duplica avisos ni log.
    sent.clear();
    jobService.runTick(MADRID_0900_SUMMER);
    assertThat(messagesFor(anaToken)).isEmpty();
    assertThat(messagesFor(betoToken)).isEmpty();
    assertThat(logCount(ana.id(), casa.id(), "EXPIRING")).isEqualTo(2);
    assertThat(logCount(beto.id(), casa.id(), "EXPIRING")).isEqualTo(1);

    // Al día local siguiente se vuelve a avisar una vez por lote.
    sent.clear();
    jobService.runTick(Instant.parse("2026-06-16T07:00:00Z"));
    List<PushMessage> anaNextDay = messagesFor(anaToken);
    assertThat(anaNextDay).hasSize(2);
    assertThat(anaNextDay)
        .anySatisfy(
            m -> {
              assertThat(m.data().get("itemId")).isEqualTo(oneDay.toString());
              assertThat(m.body()).isEqualTo("Leche caduca hoy");
            });
    assertThat(messagesFor(betoToken)).hasSize(1);
    assertThat(messagesFor(betoToken).get(0).body()).isEqualTo("Leche expires today");
    assertThat(logCount(ana.id(), casa.id(), "EXPIRING")).isEqualTo(4);
    assertThat(logCount(beto.id(), casa.id(), "EXPIRING")).isEqualTo(2);
  }

  @Test
  void usesHouseholdTimezoneForAlertsAndSummaryTimes() throws Exception {
    UserSession ana = registerUser();
    UserSession beto = registerUser();
    HouseholdResponse madrid = createHousehold(ana, "Madrid");
    addAndReturnMember(ana, madrid.id(), beto);
    String anaToken = "ana-" + UUID.randomUUID();
    String betoToken = "beto-" + UUID.randomUUID();
    registerDevice(ana, anaToken);
    registerDevice(beto, betoToken);
    savePreferences(ana, madrid.id(), 3, true, "08:30");
    ProductResponse leche = createProduct(ana, madrid.id(), "Leche");
    createItemWithExpiry(ana, madrid.id(), leche.id(), "2026-06-16");

    UserSession carlos = registerUser();
    HouseholdResponse utc = createHouseholdWithTimezone(carlos, "UTC home", "UTC");
    String carlosToken = "carlos-" + UUID.randomUUID();
    registerDevice(carlos, carlosToken);
    ProductResponse pan = createProduct(carlos, utc.id(), "Pan");
    createItemWithExpiry(carlos, utc.id(), pan.id(), "2026-06-16");

    // 08:20 en Madrid (UTC+2): ni resumen (08:30) ni alertas (09:00).
    jobService.runTick(Instant.parse("2026-06-15T06:20:00Z"));
    assertThat(messagesFor(anaToken)).isEmpty();
    assertThat(messagesFor(carlosToken)).isEmpty();

    // 08:30 en Madrid: solo el resumen diario de Ana (Beto no lo tiene activo).
    jobService.runTick(Instant.parse("2026-06-15T06:30:00Z"));
    List<PushMessage> anaSummary = messagesFor(anaToken);
    assertThat(anaSummary).hasSize(1);
    assertThat(anaSummary.get(0).data()).containsEntry("kind", "DAILY_SUMMARY");
    assertThat(anaSummary.get(0).title()).isEqualTo("Resumen de caducidades");
    assertThat(anaSummary.get(0).body()).isEqualTo("1 lote caduca pronto: Leche");
    assertThat(messagesFor(betoToken)).isEmpty();
    assertThat(logCount(ana.id(), madrid.id(), "EXPIRING")).isZero();
    assertThat(logCount(ana.id(), madrid.id(), "DAILY_SUMMARY")).isEqualTo(1);

    // 09:00 en Madrid = 07:00 UTC: alertas en Madrid, nada aún en el hogar UTC.
    jobService.runTick(Instant.parse("2026-06-15T07:00:00Z"));
    assertThat(messagesFor(anaToken)).hasSize(2);
    assertThat(messagesFor(anaToken).stream().filter(m -> m.data().get("kind").equals("EXPIRING")))
        .hasSize(1);
    assertThat(messagesFor(betoToken)).hasSize(1);
    assertThat(messagesFor(betoToken).get(0).data()).containsEntry("kind", "EXPIRING");
    assertThat(messagesFor(carlosToken)).isEmpty();
    assertThat(logCount(ana.id(), madrid.id(), "DAILY_SUMMARY")).isEqualTo(1);

    // 09:00 UTC: alertas del hogar UTC. El resumen de Ana no se repite.
    sent.clear();
    jobService.runTick(Instant.parse("2026-06-15T09:00:00Z"));
    assertThat(messagesFor(carlosToken)).hasSize(1);
    assertThat(messagesFor(carlosToken).get(0).title()).isEqualTo("Caducidad próxima");
    assertThat(messagesFor(anaToken)).isEmpty();
    assertThat(logCount(carlos.id(), utc.id(), "EXPIRING")).isEqualTo(1);
  }

  @Test
  void winterTimeUsesOneHourOffsetForHouseholdTimezone() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse madrid = createHousehold(ana, "Madrid invierno");
    String token = "ana-" + UUID.randomUUID();
    registerDevice(ana, token);
    ProductResponse leche = createProduct(ana, madrid.id(), "Leche");
    createItemWithExpiry(ana, madrid.id(), leche.id(), "2026-01-16");

    // 08:59 CET (UTC+1) todavía no toca.
    jobService.runTick(Instant.parse("2026-01-15T07:59:00Z"));
    assertThat(messagesFor(token)).isEmpty();

    // 09:00 CET sí.
    jobService.runTick(Instant.parse("2026-01-15T08:00:00Z"));
    assertThat(messagesFor(token)).hasSize(1);
    assertThat(logCount(ana.id(), madrid.id(), "EXPIRING")).isEqualTo(1);
  }

  @Test
  void dailySummaryIsPerUserAndOmittedWhenNothingToSummarize() throws Exception {
    UserSession ana = registerUser();
    UserSession beto = registerUser();
    UserSession carlos = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa resumen");
    addAndReturnMember(ana, casa.id(), beto);
    addAndReturnMember(ana, casa.id(), carlos);
    String anaToken = "ana-" + UUID.randomUUID();
    String betoToken = "beto-" + UUID.randomUUID();
    String carlosToken = "carlos-" + UUID.randomUUID();
    registerDevice(ana, anaToken);
    registerDevice(beto, betoToken);
    registerDevice(carlos, carlosToken);
    savePreferences(ana, casa.id(), 3, true, "09:00");
    savePreferences(beto, casa.id(), 3, false, "09:00");
    savePreferences(carlos, casa.id(), 1, true, "09:00");
    ProductResponse leche = createProduct(ana, casa.id(), "Leche");
    createItemWithExpiry(ana, casa.id(), leche.id(), "2026-06-17");

    jobService.runTick(MADRID_0900_SUMMER);

    assertThat(messagesFor(anaToken))
        .extracting(m -> m.data().get("kind"))
        .containsExactlyInAnyOrder("EXPIRING", "DAILY_SUMMARY");
    assertThat(messagesFor(betoToken)).hasSize(1);
    assertThat(messagesFor(betoToken).get(0).data()).containsEntry("kind", "EXPIRING");
    // Carlos no tiene lotes dentro de su umbral de 1 día: ni alerta ni resumen vacío.
    assertThat(messagesFor(carlosToken)).isEmpty();
    assertThat(logCount(ana.id(), casa.id(), "EXPIRING")).isEqualTo(1);
    assertThat(logCount(ana.id(), casa.id(), "DAILY_SUMMARY")).isEqualTo(1);
    assertThat(logCount(beto.id(), casa.id(), "EXPIRING")).isEqualTo(1);
    assertThat(logCount(beto.id(), casa.id(), "DAILY_SUMMARY")).isZero();
    assertThat(logCount(carlos.id(), casa.id(), "EXPIRING")).isZero();
    assertThat(logCount(carlos.id(), casa.id(), "DAILY_SUMMARY")).isZero();

    // Repetir el tick no duplica ni alertas ni resumen.
    sent.clear();
    jobService.runTick(MADRID_0900_SUMMER);
    assertThat(messagesFor(anaToken)).isEmpty();
    assertThat(messagesFor(betoToken)).isEmpty();

    // Un hogar con solo lotes lejanos no genera resumen vacío.
    UserSession dave = registerUser();
    HouseholdResponse lejos = createHousehold(dave, "Lejos");
    String daveToken = "dave-" + UUID.randomUUID();
    registerDevice(dave, daveToken);
    savePreferences(dave, lejos.id(), 3, true, "09:00");
    ProductResponse arroz = createProduct(dave, lejos.id(), "Arroz");
    createItemWithExpiry(dave, lejos.id(), arroz.id(), "2026-06-25");
    jobService.runTick(MADRID_0900_SUMMER);
    assertThat(messagesFor(daveToken)).isEmpty();
    assertThat(logCount(dave.id(), lejos.id(), "DAILY_SUMMARY")).isZero();
  }

  @Test
  void removesInvalidTokensAndContinuesAfterFailures() throws Exception {
    UserSession ana = registerUser();
    UserSession beto = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa errores");
    addAndReturnMember(ana, casa.id(), beto);
    String invalidToken = "invalid-" + UUID.randomUUID();
    String okToken = "ok-" + UUID.randomUUID();
    String throwingToken = "throw-" + UUID.randomUUID();
    String failToken = "fail-" + UUID.randomUUID();
    registerDevice(ana, invalidToken);
    registerDevice(ana, okToken);
    registerDevice(ana, throwingToken);
    registerDevice(beto, failToken);
    ProductResponse leche = createProduct(ana, casa.id(), "Leche");
    UUID itemId = createItemWithExpiry(ana, casa.id(), leche.id(), "2026-06-16");

    doAnswer(
            invocation -> {
              PushMessage message = invocation.getArgument(0);
              sent.add(message);
              if (message.token().equals(invalidToken)) {
                return PushResult.INVALID_TOKEN;
              }
              if (message.token().equals(throwingToken)) {
                throw new IllegalStateException("fallo simulado del proveedor");
              }
              if (message.token().equals(failToken)) {
                return PushResult.FAILED;
              }
              return PushResult.SENT;
            })
        .when(pushSender)
        .send(any());

    jobService.runTick(MADRID_0900_SUMMER);

    // El token inválido se elimina; los demás (incluido el que falló) se conservan.
    assertThat(tokenCount(ana, invalidToken)).isZero();
    assertThat(tokenCount(ana, okToken)).isEqualTo(1);
    assertThat(tokenCount(ana, throwingToken)).isEqualTo(1);
    assertThat(tokenCount(beto, failToken)).isEqualTo(1);

    // El envío correcto a Ana basta para registrar su aviso; Beto falló y se reintentará.
    assertThat(messagesFor(okToken)).hasSize(1);
    assertThat(messagesFor(throwingToken)).hasSize(1);
    assertThat(messagesFor(failToken)).hasSize(1);
    assertThat(logCount(ana.id(), casa.id(), "EXPIRING")).isEqualTo(1);
    assertThat(logCount(beto.id(), casa.id(), "EXPIRING")).isZero();

    // Siguiente tick: Ana ya está registrada; Beto reintenta y ahora sí se entrega.
    sent.clear();
    doAnswer(
            invocation -> {
              PushMessage message = invocation.getArgument(0);
              sent.add(message);
              return PushResult.SENT;
            })
        .when(pushSender)
        .send(any());
    jobService.runTick(MADRID_0900_SUMMER);

    assertThat(messagesFor(okToken)).isEmpty();
    assertThat(messagesFor(invalidToken)).isEmpty();
    assertThat(messagesFor(throwingToken)).isEmpty();
    assertThat(messagesFor(failToken)).hasSize(1);
    assertThat(messagesFor(failToken).get(0).data()).containsEntry("itemId", itemId.toString());
    assertThat(logCount(ana.id(), casa.id(), "EXPIRING")).isEqualTo(1);
    assertThat(logCount(beto.id(), casa.id(), "EXPIRING")).isEqualTo(1);
  }
}

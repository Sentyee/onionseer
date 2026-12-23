package io.github.sentyee.despensa.notifications.service;

import io.github.sentyee.despensa.notifications.client.PushMessage;
import io.github.sentyee.despensa.notifications.client.PushResult;
import io.github.sentyee.despensa.notifications.client.PushSender;
import io.github.sentyee.despensa.notifications.domain.NotificationKind;
import io.github.sentyee.despensa.notifications.domain.NotificationLog;
import io.github.sentyee.despensa.notifications.repository.NotificationLogRepository;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Job diario de notificaciones de caducidad.
 *
 * <p>Puede ejecutarse cada pocos minutos: para cada hogar calcula la fecha/hora local con su zona
 * horaria, envía alertas EXPIRING a partir de la hora configurada y resúmenes diarios a partir de
 * la hora personal de cada usuario. La idempotencia se apoya en {@code notification_log} (aviso por
 * usuario/lote/día para alertas y por usuario/día para el resumen) y en los índices únicos
 * parciales de la base. Un error en un hogar, miembro o token no interrumpe el resto.
 */
@Service
public class NotificationJobService {

  private static final Logger log = LoggerFactory.getLogger(NotificationJobService.class);
  private static final int MAX_DAYS_BEFORE = 30;

  private final JdbcTemplate jdbcTemplate;
  private final NotificationLogRepository logRepository;
  private final PushSender pushSender;
  private final Clock clock;
  private final LocalTime expiringTime;

  public NotificationJobService(
      JdbcTemplate jdbcTemplate,
      NotificationLogRepository logRepository,
      PushSender pushSender,
      Clock clock,
      @Value("${notifications.job.expiring-time:09:00}") String expiringTime) {
    this.jdbcTemplate = jdbcTemplate;
    this.logRepository = logRepository;
    this.pushSender = pushSender;
    this.clock = clock;
    try {
      this.expiringTime = LocalTime.parse(expiringTime);
    } catch (DateTimeException e) {
      throw new IllegalStateException(
          "notifications.job.expiring-time debe tener formato HH:mm (valor: " + expiringTime + ")",
          e);
    }
  }

  public void runScheduledTick() {
    runTick(clock.instant());
  }

  /** Ejecuta un tick completo con un instante dado (inyectable en tests). */
  public void runTick(Instant now) {
    List<HouseholdRow> households = loadHouseholds();
    for (HouseholdRow household : households) {
      try {
        processHousehold(household, now);
      } catch (RuntimeException e) {
        log.error(
            "Error procesando notificaciones del hogar {}: {}",
            household.id(),
            e.getClass().getSimpleName(),
            e);
      }
    }
  }

  private void processHousehold(HouseholdRow household, Instant now) {
    ZoneId zone;
    try {
      zone = ZoneId.of(household.timezone());
    } catch (DateTimeException e) {
      log.warn(
          "Hogar {} con zona horaria inválida '{}'; se omite",
          household.id(),
          household.timezone());
      return;
    }
    ZonedDateTime localNow = now.atZone(zone);
    LocalDate today = localNow.toLocalDate();
    LocalTime localTime = localNow.toLocalTime();
    boolean alertsDue = !localTime.isBefore(expiringTime);

    List<MemberRow> members = loadMembers(household.id());
    if (members.isEmpty()) {
      return;
    }
    List<ItemRow> items = loadItems(household.id(), today, today.plusDays(MAX_DAYS_BEFORE));
    if (items.isEmpty()) {
      return;
    }

    for (MemberRow member : members) {
      try {
        processMember(household.id(), member, items, today, localTime, alertsDue, now);
      } catch (RuntimeException e) {
        log.error(
            "Error procesando notificaciones del usuario {} en el hogar {}: {}",
            member.userId(),
            household.id(),
            e.getClass().getSimpleName(),
            e);
      }
    }
  }

  private void processMember(
      UUID householdId,
      MemberRow member,
      List<ItemRow> allItems,
      LocalDate today,
      LocalTime localTime,
      boolean alertsDue,
      Instant now) {
    List<DeviceRow> tokens = loadTokens(member.userId());
    if (tokens.isEmpty()) {
      return;
    }
    LocalDate threshold = today.plusDays(member.daysBefore());
    List<ItemRow> eligible =
        allItems.stream()
            .filter(
                item -> !item.expiresOn().isBefore(today) && !item.expiresOn().isAfter(threshold))
            .toList();
    if (eligible.isEmpty()) {
      return;
    }

    if (alertsDue) {
      for (ItemRow item : eligible) {
        if (tokens.isEmpty()) {
          break;
        }
        if (logRepository.existsByUserIdAndHouseholdIdAndItemIdAndKindAndSentOn(
            member.userId(), householdId, item.id(), NotificationKind.EXPIRING, today)) {
          continue;
        }
        String itemName = displayName(item, member.locale());
        NotificationMessages.Text text =
            NotificationMessages.expiring(
                member.locale(),
                itemName,
                item.expiresOn(),
                ChronoUnit.DAYS.between(today, item.expiresOn()));
        Map<String, String> data = new HashMap<>();
        data.put("kind", NotificationKind.EXPIRING.name());
        data.put("householdId", householdId.toString());
        data.put("itemId", item.id().toString());
        if (deliver(tokens, text, data)) {
          recordLog(member.userId(), householdId, item.id(), NotificationKind.EXPIRING, today, now);
        }
      }
    }

    if (member.dailySummary()
        && !tokens.isEmpty()
        && !localTime.isBefore(parseSummaryTime(member.summaryTime()))
        && !logRepository.existsByUserIdAndHouseholdIdAndItemIdIsNullAndKindAndSentOn(
            member.userId(), householdId, NotificationKind.DAILY_SUMMARY, today)) {
      List<String> names =
          eligible.stream().map(item -> displayName(item, member.locale())).toList();
      NotificationMessages.Text text = NotificationMessages.dailySummary(member.locale(), names);
      Map<String, String> data = new HashMap<>();
      data.put("kind", NotificationKind.DAILY_SUMMARY.name());
      data.put("householdId", householdId.toString());
      if (deliver(tokens, text, data)) {
        recordLog(member.userId(), householdId, null, NotificationKind.DAILY_SUMMARY, today, now);
      }
    }
  }

  /**
   * Envía a todos los tokens dados y elimina los que FCM marca como inválidos. Devuelve true si al
   * menos un token aceptó el mensaje (para registrar el envío y no duplicarlo).
   */
  private boolean deliver(
      List<DeviceRow> tokens, NotificationMessages.Text text, Map<String, String> data) {
    boolean anySent = false;
    Iterator<DeviceRow> iterator = tokens.iterator();
    while (iterator.hasNext()) {
      DeviceRow device = iterator.next();
      PushResult result;
      try {
        result = pushSender.send(new PushMessage(device.token(), text.title(), text.body(), data));
      } catch (RuntimeException e) {
        log.warn(
            "PushSender lanzó una excepción para el dispositivo {}: {}",
            device.id(),
            e.getClass().getSimpleName());
        result = PushResult.FAILED;
      }
      if (result == null) {
        result = PushResult.FAILED;
      }
      switch (result) {
        case SENT -> anySent = true;
        case INVALID_TOKEN -> {
          removeDeviceToken(device.id());
          iterator.remove();
        }
        case FAILED ->
            log.warn(
                "No se pudo entregar la notificación al dispositivo {}; se reintentará",
                device.id());
      }
    }
    return anySent;
  }

  private void removeDeviceToken(UUID deviceId) {
    try {
      jdbcTemplate.update("delete from device_tokens where id = ?", deviceId);
    } catch (RuntimeException e) {
      log.warn(
          "No se pudo eliminar el token inválido {}: {}", deviceId, e.getClass().getSimpleName());
    }
  }

  private void recordLog(
      UUID userId,
      UUID householdId,
      UUID itemId,
      NotificationKind kind,
      LocalDate sentOn,
      Instant now) {
    try {
      logRepository.saveAndFlush(
          new NotificationLog(userId, householdId, itemId, kind, sentOn, now));
    } catch (DataIntegrityViolationException e) {
      // Otro tick/instancia ya lo registró: el índice único parcial hace su trabajo.
    } catch (RuntimeException e) {
      log.warn(
          "No se pudo registrar notification_log ({}): {}", kind, e.getClass().getSimpleName());
    }
  }

  private List<HouseholdRow> loadHouseholds() {
    return jdbcTemplate.query(
        "select id, timezone from households order by id",
        (rs, rowNum) ->
            new HouseholdRow(UUID.fromString(rs.getString("id")), rs.getString("timezone")));
  }

  private List<MemberRow> loadMembers(UUID householdId) {
    return jdbcTemplate.query(
        """
        select hm.user_id as user_id,
               u.locale as locale,
               coalesce(p.days_before_default, 3) as days_before_default,
               coalesce(p.daily_summary, false) as daily_summary,
               coalesce(p.summary_time, '09:00') as summary_time
        from household_members hm
        join users u on u.id = hm.user_id
        left join notification_preferences p
          on p.user_id = hm.user_id and p.household_id = hm.household_id
        where hm.household_id = ?
        order by hm.user_id
        """,
        (rs, rowNum) ->
            new MemberRow(
                UUID.fromString(rs.getString("user_id")),
                rs.getString("locale"),
                rs.getInt("days_before_default"),
                rs.getBoolean("daily_summary"),
                rs.getString("summary_time")),
        householdId);
  }

  private List<DeviceRow> loadTokens(UUID userId) {
    return new ArrayList<>(
        jdbcTemplate.query(
            "select id, fcm_token from device_tokens where user_id = ? order by created_at, id",
            (rs, rowNum) ->
                new DeviceRow(UUID.fromString(rs.getString("id")), rs.getString("fcm_token")),
            userId));
  }

  private List<ItemRow> loadItems(UUID householdId, LocalDate from, LocalDate to) {
    return jdbcTemplate.query(
        """
        select i.id as item_id,
               i.kind as kind,
               i.recipe_ref as recipe_ref,
               p.name as product_name,
               i.expires_on as expires_on
        from inventory_items i
        left join products p on p.id = i.product_id
        where i.household_id = ?
          and i.deleted_at is null
          and i.expires_on is not null
          and i.expires_on >= ?
          and i.expires_on <= ?
        order by i.expires_on, i.id
        """,
        (rs, rowNum) ->
            new ItemRow(
                UUID.fromString(rs.getString("item_id")),
                rs.getString("kind"),
                rs.getString("recipe_ref"),
                rs.getString("product_name"),
                rs.getDate("expires_on").toLocalDate()),
        householdId,
        from,
        to);
  }

  private String displayName(ItemRow item, String locale) {
    if (item.productName() != null && !item.productName().isBlank()) {
      return item.productName().trim();
    }
    if (item.recipeRef() != null && !item.recipeRef().isBlank()) {
      return item.recipeRef().trim();
    }
    boolean english = locale != null && "en".equalsIgnoreCase(locale.trim());
    if ("PREPARED_DISH".equals(item.kind())) {
      return english ? "Prepared dish" : "Plato preparado";
    }
    return english ? "Product" : "Producto";
  }

  private LocalTime parseSummaryTime(String value) {
    try {
      return LocalTime.parse(value);
    } catch (DateTimeException e) {
      return LocalTime.of(9, 0);
    }
  }

  private record HouseholdRow(UUID id, String timezone) {}

  private record MemberRow(
      UUID userId, String locale, int daysBefore, boolean dailySummary, String summaryTime) {}

  private record DeviceRow(UUID id, String token) {}

  private record ItemRow(
      UUID id, String kind, String recipeRef, String productName, LocalDate expiresOn) {}
}

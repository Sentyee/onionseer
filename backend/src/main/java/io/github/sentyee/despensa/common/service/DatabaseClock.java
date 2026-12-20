package io.github.sentyee.despensa.common.service;

import java.time.Instant;
import java.time.OffsetDateTime;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Reloj del servidor basado en PostgreSQL.
 *
 * <p>Las escrituras de inventario llaman a {@link #now()} siempre después de bloquear la fila del
 * hogar ({@code SELECT ... FOR UPDATE}). Así el orden de los timestamps coincide con el orden de
 * commit de las transacciones y el cursor de sincronización no se salta filas que confirman tarde.
 * A diferencia de {@code now()} de PostgreSQL (hora de inicio de la transacción), {@code
 * clock_timestamp()} devuelve la hora real en el momento de la consulta, ya con el lock cogido. El
 * JdbcTemplate participa en la transacción gestionada por Spring.
 */
@Component
public class DatabaseClock {

  private final JdbcTemplate jdbcTemplate;

  public DatabaseClock(JdbcTemplate jdbcTemplate) {
    this.jdbcTemplate = jdbcTemplate;
  }

  public Instant now() {
    OffsetDateTime timestamp =
        jdbcTemplate.queryForObject("select clock_timestamp()", OffsetDateTime.class);
    if (timestamp == null) {
      throw new IllegalStateException("clock_timestamp() no devolvió ningún valor");
    }
    return timestamp.toInstant();
  }
}

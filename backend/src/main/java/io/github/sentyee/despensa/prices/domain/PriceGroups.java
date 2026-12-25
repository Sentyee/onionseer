package io.github.sentyee.despensa.prices.domain;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import java.util.List;

/**
 * Grupos de alimentos usados en el gasto mensual. Los productos sin grupo resoluble se agrupan como
 * {@link #SIN_CLASIFICAR}, sin confundirlos con {@code OTROS}.
 */
public final class PriceGroups {

  public static final String SIN_CLASIFICAR = "SIN_CLASIFICAR";

  public static final List<String> CANONICAL_ORDER =
      List.of(
          FoodGroups.FRUTA,
          FoodGroups.VERDURA,
          FoodGroups.PROTEINA,
          FoodGroups.CEREAL,
          FoodGroups.LEGUMBRE,
          FoodGroups.LACTEO,
          FoodGroups.GRASA,
          FoodGroups.PLATO_PREPARADO,
          FoodGroups.OTROS,
          SIN_CLASIFICAR);

  private PriceGroups() {}

  /** Grupo válido o {@link #SIN_CLASIFICAR} si no lo es. */
  public static String normalize(String group) {
    return FoodGroups.isValid(group) ? group : SIN_CLASIFICAR;
  }

  public static int orderOf(String group) {
    int index = CANONICAL_ORDER.indexOf(group);
    return index >= 0 ? index : CANONICAL_ORDER.size();
  }
}

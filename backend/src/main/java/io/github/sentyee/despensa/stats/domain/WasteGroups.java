package io.github.sentyee.despensa.stats.domain;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import java.util.List;

/**
 * Grupos de alimentos de las estadísticas de desperdicio. Mantiene el orden canónico de todo el
 * proyecto e incluye {@code SIN_CLASIFICAR} al final para productos sin grupo resoluble.
 */
public final class WasteGroups {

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

  private WasteGroups() {}

  public static int orderOf(String group) {
    int index = CANONICAL_ORDER.indexOf(group);
    return index >= 0 ? index : CANONICAL_ORDER.size();
  }
}

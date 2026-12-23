package io.github.sentyee.despensa.catalog.domain;

import java.util.Set;

/** Grupos de alimentos admitidos, alineados con el CHECK de food_catalog y shelf_life_rules. */
public final class FoodGroups {

  public static final String FRUTA = "FRUTA";
  public static final String VERDURA = "VERDURA";
  public static final String PROTEINA = "PROTEINA";
  public static final String CEREAL = "CEREAL";
  public static final String LEGUMBRE = "LEGUMBRE";
  public static final String LACTEO = "LACTEO";
  public static final String GRASA = "GRASA";
  public static final String PLATO_PREPARADO = "PLATO_PREPARADO";
  public static final String OTROS = "OTROS";

  public static final Set<String> ALL =
      Set.of(FRUTA, VERDURA, PROTEINA, CEREAL, LEGUMBRE, LACTEO, GRASA, PLATO_PREPARADO, OTROS);

  private FoodGroups() {}

  public static boolean isValid(String value) {
    return value != null && ALL.contains(value);
  }
}

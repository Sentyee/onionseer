package io.github.sentyee.despensa.inventory.domain;

/** Un lote puede ser un ingrediente (con producto) o un plato preparado (sin producto). */
public enum ItemKind {
  INGREDIENT,
  PREPARED_DISH
}

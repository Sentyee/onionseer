package io.github.sentyee.despensa.catalog.domain;

import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Traduce las categorías canónicas de Open Food Facts ({@code categories_tags}, p. ej. {@code
 * en:yogurts}) a un grupo de alimentos de la app y, cuando la categoría es inequívoca, a un nombre
 * concreto del catálogo. Las reglas están ordenadas de más específica a más general: gana la
 * primera que coincide con alguna etiqueta. Si nada coincide devuelve vacío (no se inventa grupo).
 */
public final class OffCategoryMapper {

  public record Match(String foodGroup, String catalogFoodName) {}

  private record Rule(String keyword, String foodGroup, String catalogFoodName) {}

  private static final List<Rule> RULES =
      List.of(
          // Bebidas vegetales: antes que "milks" para no clasificarlas como lácteo.
          rule("plant-based-milks", FoodGroups.OTROS, null),
          rule("plant-based-milk", FoodGroups.OTROS, null),
          rule("oat-milks", FoodGroups.OTROS, "Bebida vegetal de avena"),
          rule("oat-milk", FoodGroups.OTROS, "Bebida vegetal de avena"),
          rule("soy-milks", FoodGroups.OTROS, null),
          rule("soy-milk", FoodGroups.OTROS, null),
          rule("almond-milks", FoodGroups.OTROS, null),
          rule("almond-milk", FoodGroups.OTROS, null),
          rule("rice-milks", FoodGroups.OTROS, null),
          rule("rice-milk", FoodGroups.OTROS, null),
          rule("coconut-milks", FoodGroups.OTROS, null),
          rule("coconut-milk", FoodGroups.OTROS, null),
          // Lácteos: yogures, leches, quesos, grasas lácteas.
          rule("greek-yogurts", FoodGroups.LACTEO, "Yogur griego"),
          rule("fruit-yogurts", FoodGroups.LACTEO, "Yogur de frutas"),
          rule("plain-yogurts", FoodGroups.LACTEO, "Yogur natural"),
          rule("yogurts", FoodGroups.LACTEO, null),
          rule("yogurt", FoodGroups.LACTEO, null),
          rule("semi-skimmed-milks", FoodGroups.LACTEO, "Leche semidesnatada"),
          rule("skimmed-milks", FoodGroups.LACTEO, "Leche desnatada"),
          rule("whole-milks", FoodGroups.LACTEO, "Leche entera"),
          rule("condensed-milks", FoodGroups.LACTEO, "Leche condensada"),
          rule("evaporated-milks", FoodGroups.LACTEO, "Leche evaporada"),
          rule("milks", FoodGroups.LACTEO, "Leche"),
          rule("milk", FoodGroups.LACTEO, "Leche"),
          rule("fresh-cheeses", FoodGroups.LACTEO, "Queso fresco"),
          rule("semi-cured-cheeses", FoodGroups.LACTEO, "Queso semicurado"),
          rule("cured-cheeses", FoodGroups.LACTEO, "Queso curado"),
          rule("cream-cheeses", FoodGroups.LACTEO, "Queso crema"),
          rule("grated-cheeses", FoodGroups.LACTEO, "Queso rallado"),
          rule("mozzarella", FoodGroups.LACTEO, "Mozzarella"),
          rule("parmesan", FoodGroups.LACTEO, "Parmesano"),
          rule("cheeses", FoodGroups.LACTEO, null),
          rule("cheese", FoodGroups.LACTEO, null),
          rule("peanut-butters", FoodGroups.GRASA, "Crema de cacahuete"),
          rule("butters", FoodGroups.LACTEO, "Mantequilla"),
          rule("butter", FoodGroups.LACTEO, "Mantequilla"),
          rule("fresh-creams", FoodGroups.LACTEO, "Nata"),
          rule("kefir", FoodGroups.LACTEO, "Kéfir"),
          rule("dairies", FoodGroups.LACTEO, null),
          rule("dairy", FoodGroups.LACTEO, null),
          rule("dairy-desserts", FoodGroups.LACTEO, null),
          // Cereales y derivados.
          rule("pastas", FoodGroups.CEREAL, "Pasta"),
          rule("pasta", FoodGroups.CEREAL, "Pasta"),
          rule("macaroni", FoodGroups.CEREAL, "Macarrón"),
          rule("spaghetti", FoodGroups.CEREAL, "Espagueti"),
          rule("noodles", FoodGroups.CEREAL, "Fideos"),
          rule("basmati-rices", FoodGroups.CEREAL, "Arroz basmati"),
          rule("brown-rices", FoodGroups.CEREAL, "Arroz integral"),
          rule("rices", FoodGroups.CEREAL, "Arroz"),
          rule("rice", FoodGroups.CEREAL, "Arroz"),
          rule("flours", FoodGroups.CEREAL, "Harina de trigo"),
          rule("flour", FoodGroups.CEREAL, "Harina de trigo"),
          rule("breakfast-cereals", FoodGroups.CEREAL, "Cereal de desayuno"),
          rule("oats", FoodGroups.CEREAL, "Avena"),
          rule("breads", FoodGroups.CEREAL, null),
          rule("bread", FoodGroups.CEREAL, null),
          rule("biscuits", FoodGroups.CEREAL, "Galleta"),
          rule("cereals", FoodGroups.CEREAL, null),
          rule("cereal", FoodGroups.CEREAL, null),
          // Legumbres.
          rule("dried-peas", FoodGroups.LEGUMBRE, "Guisante seco"),
          rule("lentils", FoodGroups.LEGUMBRE, "Lenteja"),
          rule("chickpeas", FoodGroups.LEGUMBRE, "Garbanzo"),
          rule("white-beans", FoodGroups.LEGUMBRE, "Alubia blanca"),
          rule("kidney-beans", FoodGroups.LEGUMBRE, "Alubia roja"),
          rule("black-beans", FoodGroups.LEGUMBRE, "Alubia negra"),
          rule("broad-beans", FoodGroups.LEGUMBRE, "Habas"),
          rule("soybeans", FoodGroups.LEGUMBRE, "Soja"),
          rule("legumes", FoodGroups.LEGUMBRE, null),
          rule("pulses", FoodGroups.LEGUMBRE, null),
          // Frutas y verduras.
          rule("fruits", FoodGroups.FRUTA, null),
          rule("fruit", FoodGroups.FRUTA, null),
          rule("apples", FoodGroups.FRUTA, "Manzana"),
          rule("bananas", FoodGroups.FRUTA, "Plátano"),
          rule("oranges", FoodGroups.FRUTA, "Naranja"),
          rule("strawberries", FoodGroups.FRUTA, "Fresa"),
          rule("green-beans", FoodGroups.VERDURA, "Judía verde"),
          rule("green-peas", FoodGroups.VERDURA, "Guisante"),
          rule("potatoes", FoodGroups.VERDURA, "Patata"),
          rule("tomatoes", FoodGroups.VERDURA, "Tomate"),
          rule("carrots", FoodGroups.VERDURA, "Zanahoria"),
          rule("onions", FoodGroups.VERDURA, "Cebolla"),
          rule("garlic", FoodGroups.VERDURA, "Ajo"),
          rule("mushrooms", FoodGroups.VERDURA, "Champiñón"),
          rule("lettuces", FoodGroups.VERDURA, "Lechuga"),
          rule("spinach", FoodGroups.VERDURA, "Espinaca"),
          rule("zucchini", FoodGroups.VERDURA, "Calabacín"),
          rule("eggplants", FoodGroups.VERDURA, "Berenjena"),
          rule("pumpkins", FoodGroups.VERDURA, "Calabaza"),
          rule("vegetables", FoodGroups.VERDURA, null),
          rule("vegetable", FoodGroups.VERDURA, null),
          // Proteínas: carnes, pescados, huevos y alternativas.
          rule("canned-tunas", FoodGroups.PROTEINA, "Atún en lata"),
          rule("cooked-hams", FoodGroups.PROTEINA, "Jamón cocido"),
          rule("cured-hams", FoodGroups.PROTEINA, "Jamón serrano"),
          rule("chicken", FoodGroups.PROTEINA, "Pollo"),
          rule("beef", FoodGroups.PROTEINA, "Ternera"),
          rule("pork", FoodGroups.PROTEINA, "Cerdo"),
          rule("sausages", FoodGroups.PROTEINA, "Salchicha"),
          rule("chorizo", FoodGroups.PROTEINA, "Chorizo"),
          rule("bacon", FoodGroups.PROTEINA, "Bacón"),
          rule("salmon", FoodGroups.PROTEINA, "Salmón"),
          rule("sardines", FoodGroups.PROTEINA, "Sardina"),
          rule("eggs", FoodGroups.PROTEINA, "Huevo"),
          rule("tofu", FoodGroups.PROTEINA, "Tofu"),
          rule("tempeh", FoodGroups.PROTEINA, "Tempeh"),
          rule("seitan", FoodGroups.PROTEINA, "Seitán"),
          rule("meats", FoodGroups.PROTEINA, null),
          rule("meat", FoodGroups.PROTEINA, null),
          rule("poultry", FoodGroups.PROTEINA, null),
          rule("fishes", FoodGroups.PROTEINA, null),
          rule("fish", FoodGroups.PROTEINA, null),
          // Grasas, aceites y frutos secos.
          rule("olive-oils", FoodGroups.GRASA, "Aceite de oliva"),
          rule("sunflower-oils", FoodGroups.GRASA, "Aceite de girasol"),
          rule("coconut-oils", FoodGroups.GRASA, "Aceite de coco"),
          rule("oils", FoodGroups.GRASA, null),
          rule("oil", FoodGroups.GRASA, null),
          rule("margarine", FoodGroups.GRASA, "Margarina"),
          rule("almonds", FoodGroups.GRASA, "Almendra"),
          rule("walnuts", FoodGroups.GRASA, "Nuez"),
          rule("hazelnuts", FoodGroups.GRASA, "Avellana"),
          rule("peanuts", FoodGroups.GRASA, "Cacahuete"),
          rule("olives", FoodGroups.GRASA, "Aceituna"),
          rule("nuts", FoodGroups.GRASA, null),
          // Despensa: salsas, condimentos, azúcares y bebidas.
          rule("tomato-sauces", FoodGroups.OTROS, "Salsa de tomate"),
          rule("ketchups", FoodGroups.OTROS, "Kétchup"),
          rule("mustards", FoodGroups.OTROS, "Mostaza"),
          rule("mayonnaises", FoodGroups.OTROS, "Mayonesa"),
          rule("sugars", FoodGroups.OTROS, "Azúcar"),
          rule("honeys", FoodGroups.OTROS, "Miel"),
          rule("salts", FoodGroups.OTROS, "Sal"),
          rule("vinegars", FoodGroups.OTROS, "Vinagre"),
          rule("broths", FoodGroups.OTROS, "Caldo"),
          rule("coffees", FoodGroups.OTROS, "Café"),
          rule("teas", FoodGroups.OTROS, "Té"),
          rule("hummus", FoodGroups.OTROS, "Hummus"),
          rule("spices", FoodGroups.OTROS, null),
          rule("condiments", FoodGroups.OTROS, null),
          rule("sauces", FoodGroups.OTROS, null),
          rule("spreads", FoodGroups.OTROS, null),
          rule("sweeteners", FoodGroups.OTROS, null),
          rule("prepared-dishes", FoodGroups.PLATO_PREPARADO, null),
          rule("prepared-meals", FoodGroups.PLATO_PREPARADO, null));

  private OffCategoryMapper() {}

  public static Optional<Match> match(Collection<String> tags) {
    if (tags == null || tags.isEmpty()) {
      return Optional.empty();
    }
    List<String> normalized =
        tags.stream()
            .filter(tag -> tag != null && !tag.isBlank())
            .map(OffCategoryMapper::normalizeTag)
            .filter(tag -> !tag.isEmpty())
            .toList();
    for (Rule rule : RULES) {
      for (String tag : normalized) {
        if (matches(tag, rule.keyword())) {
          return Optional.of(new Match(rule.foodGroup(), rule.catalogFoodName()));
        }
      }
    }
    return Optional.empty();
  }

  private static Rule rule(String keyword, String foodGroup, String catalogFoodName) {
    return new Rule(keyword, foodGroup, catalogFoodName);
  }

  private static String normalizeTag(String raw) {
    String value = raw.trim().toLowerCase(Locale.ROOT);
    int colon = value.lastIndexOf(':');
    if (colon >= 0) {
      value = value.substring(colon + 1);
    }
    return value.replace('_', '-').replace(' ', '-');
  }

  private static boolean matches(String tag, String keyword) {
    return tag.equals(keyword)
        || tag.startsWith(keyword + "-")
        || tag.endsWith("-" + keyword)
        || tag.contains("-" + keyword + "-");
  }
}

package io.github.sentyee.despensa.catalog.service;

import io.github.sentyee.despensa.catalog.api.BarcodeResponse;
import io.github.sentyee.despensa.catalog.client.BarcodeProductProvider;
import io.github.sentyee.despensa.catalog.client.ExternalBarcodeProduct;
import io.github.sentyee.despensa.catalog.domain.CatalogFoodMatcher;
import io.github.sentyee.despensa.catalog.domain.CatalogFoodRef;
import io.github.sentyee.despensa.catalog.domain.OffCategoryMapper;
import io.github.sentyee.despensa.common.domain.BarcodeNotFoundException;
import io.github.sentyee.despensa.common.domain.InvalidBarcodeException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * Consulta un código de barras al proveedor (con caché) y lo traduce al vocabulario de la app:
 * nombre localizado, unidad por defecto inferida, grupo de alimentos y alimento concreto del
 * catálogo si la coincidencia es clara. No inventa grupo ni alimento cuando no los reconoce.
 */
@Service
public class BarcodeService {

  private static final Pattern BARCODE_PATTERN = Pattern.compile("\\d{8,14}");
  private static final int MAX_NAME_LENGTH = 120;

  private final BarcodeCache cache;
  private final BarcodeProductProvider provider;
  private final CatalogService catalogService;

  public BarcodeService(
      BarcodeCache cache, BarcodeProductProvider provider, CatalogService catalogService) {
    this.cache = cache;
    this.provider = provider;
    this.catalogService = catalogService;
  }

  public BarcodeResponse lookup(String rawCode, Locale locale) {
    String code = normalizeCode(rawCode);
    ExternalBarcodeProduct product =
        cache.getOrLoad(code, provider::findByBarcode).orElseThrow(BarcodeNotFoundException::new);

    String name = selectName(product, locale);
    List<CatalogFoodRef> foods = catalogService.listFoodRefs();

    Optional<OffCategoryMapper.Match> categoryMatch =
        OffCategoryMapper.match(product.categoriesTags());
    String mappedGroup = categoryMatch.map(OffCategoryMapper.Match::foodGroup).orElse(null);

    Optional<CatalogFoodRef> concrete = matchByProductNames(foods, product, mappedGroup);
    if (concrete.isEmpty()) {
      String categoryFoodName =
          categoryMatch.map(OffCategoryMapper.Match::catalogFoodName).orElse(null);
      concrete = CatalogFoodMatcher.findByExactName(foods, categoryFoodName, mappedGroup);
    }

    String foodGroup = mappedGroup;
    UUID catalogFoodId = null;
    if (concrete.isPresent()) {
      catalogFoodId = concrete.get().id();
      if (foodGroup == null) {
        foodGroup = concrete.get().foodGroup();
      }
    }

    return new BarcodeResponse(
        code,
        name,
        truncate(product.brands(), MAX_NAME_LENGTH),
        inferUnit(product.productQuantityUnit()),
        foodGroup,
        catalogFoodId);
  }

  private static String normalizeCode(String rawCode) {
    if (rawCode == null) {
      throw new InvalidBarcodeException();
    }
    String code = rawCode.trim();
    if (!BARCODE_PATTERN.matcher(code).matches()) {
      throw new InvalidBarcodeException();
    }
    return code;
  }

  private static String selectName(ExternalBarcodeProduct product, Locale locale) {
    boolean english = locale != null && "en".equalsIgnoreCase(locale.getLanguage());
    List<String> candidates =
        english
            ? List.of(
                nullSafe(product.productNameEn()),
                nullSafe(product.productNameEs()),
                nullSafe(product.productName()))
            : List.of(
                nullSafe(product.productNameEs()),
                nullSafe(product.productNameEn()),
                nullSafe(product.productName()));
    for (String candidate : candidates) {
      if (candidate != null && !candidate.isBlank()) {
        return truncate(candidate.trim(), MAX_NAME_LENGTH);
      }
    }
    // El proveedor no devuelve productos sin nombre, pero por si llega un fake inconsistente.
    throw new BarcodeNotFoundException();
  }

  private static Optional<CatalogFoodRef> matchByProductNames(
      List<CatalogFoodRef> foods, ExternalBarcodeProduct product, String requiredGroup) {
    List<String> names = new ArrayList<>();
    for (String name :
        new String[] {product.productNameEs(), product.productNameEn(), product.productName()}) {
      if (name != null && !name.isBlank() && !names.contains(name)) {
        names.add(name);
      }
    }
    for (String name : names) {
      Optional<CatalogFoodRef> match = CatalogFoodMatcher.matchByName(foods, name, requiredGroup);
      if (match.isPresent()) {
        return match;
      }
    }
    return Optional.empty();
  }

  private static String inferUnit(String rawUnit) {
    if (rawUnit == null) {
      return "UNIT";
    }
    return switch (rawUnit.trim().toLowerCase(Locale.ROOT)) {
      case "g", "gr", "gram", "grams" -> "G";
      case "kg", "kilogram", "kilograms" -> "KG";
      case "ml" -> "ML";
      case "l", "lt", "ltr", "liter", "litre", "liters", "litres" -> "L";
      default -> "UNIT";
    };
  }

  private static String truncate(String value, int maxLength) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    if (trimmed.isEmpty()) {
      return null;
    }
    return trimmed.length() <= maxLength ? trimmed : trimmed.substring(0, maxLength).trim();
  }

  private static String nullSafe(String value) {
    return value == null ? "" : value;
  }
}

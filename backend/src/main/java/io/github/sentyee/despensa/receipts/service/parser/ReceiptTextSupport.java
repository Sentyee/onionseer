package io.github.sentyee.despensa.receipts.service.parser;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Utilidades puras compartidas por los parsers de tickets: importes, fechas, total y ruido. */
final class ReceiptTextSupport {

  private static final int MAX_NAME_LENGTH = 200;

  private static final Pattern PRICE_TOKEN_END =
      Pattern.compile(
          "(?<![\\p{L}\\d.,])(?<leadingSign>-)?"
              + "(?<value>\\d{1,3}(?:\\.\\d{3})*,\\d{1,2}|\\d+\\.\\d{1,2})"
              + "(?<trailingSign>-)?(?:\\s+[A-Z])?\\s*$");

  private static final Pattern TRAILING_CURRENCY =
      Pattern.compile(
          "(?i)(?:\\s*(?:€|eur(?:os?)?)(?:\\s*/\\s*(?:kg|g|l|ml))?"
              + "|\\s*/\\s*(?:kg|g|l|ml))\\s*$");

  private static final Pattern DATE_SLASH =
      Pattern.compile("(?<!\\d)(\\d{1,2})[/\\-.](\\d{1,2})[/\\-.](\\d{2,4})(?!\\d)");

  private static final Pattern DATE_ISO =
      Pattern.compile("(?<!\\d)(\\d{4})-(\\d{2})-(\\d{2})(?!\\d)");

  private static final Pattern DATE_EXCLUDED =
      Pattern.compile("(?i)\\b(CADUC|VENCE|VENCIMIENTO|EXPIRA|CONSUMO PREFERENTE)\\b");

  private static final Pattern TOTAL_WORD = Pattern.compile("(?i)\\bTOTAL\\b");
  private static final Pattern TOTAL_EXCLUDED =
      Pattern.compile(
          "(?i)\\b(SUBTOTAL|SUB\\s+TOTAL|ENTREGA|CAMBIO|DEVOLUCI[OÓ]N|PAGO|PAGADO"
              + "|EFECTIVO|TARJETA|DESCUENTO|AHORRO|PUNTOS)\\b"
              + "|\\bTOTAL\\s+(DE\\s+)?(ART|ART[IÍ]CULOS?|UNIDADES?|BASE|IVA|IGIC|CUOTA"
              + "|DESCUENTO|AHORRO|PUNTOS|VENTAJAS|CLUB|SIN)\\b");

  private static final List<Pattern> METADATA_PATTERNS =
      List.of(
          Pattern.compile("(?i)\\bFACTURA\\b"),
          Pattern.compile("(?i)\\bTICKET\\b"),
          Pattern.compile("(?i)\\bSIMPLIFICADA\\b"),
          Pattern.compile("(?i)\\bCIF\\b"),
          Pattern.compile("(?i)\\bNIF\\b"),
          Pattern.compile("(?i)\\bTEL(?:EFONO)?\\b"),
          Pattern.compile("(?i)\\bWWW\\."),
          Pattern.compile("(?i)\\bGRACIAS\\b"),
          Pattern.compile("(?i)\\bVUELVA\\b"),
          Pattern.compile("(?i)\\bOPERADOR\\b"),
          Pattern.compile("(?i)\\bCAJERO\\b"),
          Pattern.compile("(?i)\\bFECHA\\b"),
          Pattern.compile("(?i)\\bHORA\\b"),
          Pattern.compile("(?i)\\bDESCRIPCI[OÓ]N\\b"),
          Pattern.compile("(?i)\\bP\\.?\\s*UNIT\\b"),
          Pattern.compile("(?i)\\bP\\.?\\s*V\\.?\\s*P\\b"),
          Pattern.compile("(?i)\\bIMPORTE\\b"),
          Pattern.compile("(?i)\\bART[IÍ]CULOS?\\b"),
          Pattern.compile("(?i)\\bUNIDADES\\b"),
          Pattern.compile("(?i)\\bSUBTOTAL\\b"),
          Pattern.compile("(?i)\\bSUB\\s+TOTAL\\b"),
          Pattern.compile("(?i)\\bTOTAL\\b"),
          Pattern.compile("(?i)\\bBASE\\s+IMPONIBLE\\b"),
          Pattern.compile("(?i)\\bCUOTA\\b"),
          Pattern.compile("(?i)\\bIVA\\b"),
          Pattern.compile("(?i)\\bIGIC\\b"),
          Pattern.compile("(?i)\\bENTREGA\\b"),
          Pattern.compile("(?i)\\bEFECTIVO\\b"),
          Pattern.compile("(?i)\\bCAMBIO\\b"),
          Pattern.compile("(?i)\\bVUELTO\\b"),
          Pattern.compile("(?i)\\bDEVOLUCI[OÓ]N\\b"),
          Pattern.compile("(?i)\\bTARJETA\\b"),
          Pattern.compile("(?i)\\bPAGO\\b"),
          Pattern.compile("(?i)\\bPAGADO\\b"),
          Pattern.compile("(?i)\\bVENTA\\b"),
          Pattern.compile("(?i)\\bSOCIO\\b"),
          Pattern.compile("(?i)\\bCLUB\\b"),
          Pattern.compile("(?i)\\bACUMULADO\\b"),
          Pattern.compile("(?i)\\bSALDO\\b"),
          Pattern.compile("(?i)\\bVENTAJAS\\b"),
          Pattern.compile("(?i)\\bCONTADO\\b"),
          Pattern.compile("(?i)\\bFIRMA\\b"),
          Pattern.compile("(?i)\\bNRF\\b"),
          Pattern.compile("(?i)\\bPIE\\b"),
          Pattern.compile("(?i)\\bTELF\\b"),
          Pattern.compile("(?i)\\bTEL[EÉ]FONO\\b"),
          Pattern.compile("(?i)\\bDESCUENTO\\b"),
          Pattern.compile("(?i)\\bAHORRO\\b"),
          Pattern.compile("(?i)\\bDTO\\b"),
          Pattern.compile("(?i)\\bFIDELIZACI[OÓ]N\\b"),
          Pattern.compile("(?i)\\bLIDL\\s+PLUS\\b"),
          Pattern.compile("(?i)\\bPUNTOS\\b"),
          Pattern.compile("(?i)\\bMERCADONA\\b"),
          Pattern.compile("(?i)\\bLIDL\\b"),
          Pattern.compile("(?i)\\bCARREFOUR\\b"),
          Pattern.compile("(?i)\\bSPAR\\b"),
          Pattern.compile("(?i)\\bS\\.?\\s*A\\.?(?:\\s*U\\.?)?\\b"),
          Pattern.compile("(?i)\\bS\\.?\\s*L\\.?(?:\\s*U\\.?)?\\b"));

  private static final Pattern WEIGHT_CONTINUATION =
      Pattern.compile(
          "(?i)^(\\d+(?:[.,]\\d+)?)\\s*(kg|g)\\s*[xX*]\\s*(\\d+[.,]\\d+)"
              + "(?:\\s*(?:€|EUR))?\\s*(?:/\\s*(?:kg|g))?(.*)$");

  private static final Pattern PRICE_X_QTY_CONTINUATION =
      Pattern.compile(
          "(?i)^\\s*(\\d+[.,]\\d{1,2})\\s*[xX*]\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:ud|uds|u)?\\s*$");

  private static final Pattern QTY_X_PRICE_CONTINUATION =
      Pattern.compile(
          "(?i)^\\s*(\\d+(?:[.,]\\d+)?)\\s*[xX*]\\s*(\\d+[.,]\\d{1,2})\\s*(?:€|EUR)?\\s*$");

  private static final Pattern QTY_X_PAREN_PRICE_CONTINUATION =
      Pattern.compile(
          "(?i)^\\s*(\\d+(?:[.,]\\d+)?)\\s*[xX*]\\s*\\(\\s*(\\d+[.,]\\d{1,2})\\s*\\)"
              + "(?:\\s*(\\d+[.,]\\d{1,2}))?\\s*(?:€|EUR)?\\s*$");

  private static final Pattern INLINE_WEIGHT =
      Pattern.compile(
          "(?i)(\\d+(?:[.,]\\d+)?)\\s*(kg|g)\\s*[xX*]\\s*(\\d+[.,]\\d+)"
              + "(?:\\s*(?:€|EUR))?(?:\\s*/\\s*(?:kg|g))?");

  private static final Pattern INLINE_PRICE_X_QTY =
      Pattern.compile(
          "(?i)\\s+(\\d+[.,]\\d{1,2})\\s*[xX*]\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:ud|uds|u)?\\s*$");

  private static final Pattern INLINE_QTY_X_PRICE =
      Pattern.compile("(?i)\\s+(\\d+(?:[.,]\\d+)?)\\s*[xX*]\\s*(\\d+[.,]\\d{1,2})\\s*$");

  private static final Pattern LEADING_QUANTITY = Pattern.compile("^(\\d{1,3})\\s+(.+)$");

  private static final Pattern HAS_LETTER = Pattern.compile("\\p{L}");

  private static final Pattern SEPARATOR_LINE = Pattern.compile("^[-=*_.\\s]+$");

  private static final List<String> KNOWN_STORES =
      List.of("MERCADONA", "LIDL", "CARREFOUR", "SPAR");

  /**
   * Lista conservadora de productos que no son alimentos y no deben llegar al borrador. Es
   * deliberadamente acotada (limpieza, higiene, mascotas, parking, tabaco, etc.); los artículos
   * dudosos se conservan para que el usuario los elimine en la revisión obligatoria.
   */
  private static final Pattern NON_FOOD_PRODUCT =
      Pattern.compile(
          "(?i)\\b(?:JAB[OÓ]N|DETERGENTE|LEJ[IÍ]A|LIMPIADOR(?:A)?|LIMPIASUELOS|FREGASUELOS"
              + "|LAVAVAJILLAS|SUAVIZANTE(?:\\s+DE\\s+ROPA)?|AMBIENTADOR|INSECTICIDA"
              + "|DESODORANTE|CHAMP[UÚ]|ACONDICIONADOR|GEL\\s+DE\\s+DUCHA"
              + "|ESPUMA\\s+DE\\s+AFEITAR|CUCHILLAS?\\s+DE\\s+AFEITAR"
              + "|PASTA\\s+DE\\s+DIENTES|CEPILLO\\s+(?:DE\\s+)?DIENTES"
              + "|PAPEL\\s+HIGI[EÉ]NICO|COMPRESAS?|TAMPONES|PA[ÑN]ALES|TOALLITAS|SERVILLETAS"
              + "|CREMA\\s+DE\\s+MANOS|PARKING|TABACO|CERILLAS|MECHERO|PILAS|BOMBILLAS?"
              + "|PERI[OÓ]DICO|REVISTA|PIENSO|ARENA\\s+PARA\\s+GATOS?)\\b");

  private ReceiptTextSupport() {}

  static List<String> normalizeLines(String rawText) {
    if (rawText == null) {
      return List.of();
    }
    String normalized = rawText.replace("\r\n", "\n").replace('\r', '\n');
    String[] split = normalized.split("\n", -1);
    List<String> lines = new ArrayList<>(split.length);
    for (String line : split) {
      lines.add(line.trim().replaceAll("\\s+", " "));
    }
    return lines;
  }

  static boolean isIgnoredMetadata(String line) {
    if (line == null || line.isBlank() || SEPARATOR_LINE.matcher(line).matches()) {
      return true;
    }
    if (!HAS_LETTER.matcher(line).find()) {
      return true;
    }
    String upper = line.toUpperCase(Locale.ROOT);
    if (upper.matches("EUR(OS?)?")) {
      return true;
    }
    for (Pattern pattern : METADATA_PATTERNS) {
      if (pattern.matcher(line).find()) {
        return true;
      }
    }
    return false;
  }

  static LocalDate findDate(List<String> lines) {
    for (String line : lines) {
      if (DATE_EXCLUDED.matcher(line).find()) {
        continue;
      }
      Matcher iso = DATE_ISO.matcher(line);
      while (iso.find()) {
        LocalDate date = safeDate(Integer.parseInt(iso.group(1)), iso.group(2), iso.group(3));
        if (date != null) {
          return date;
        }
      }
      Matcher slash = DATE_SLASH.matcher(line);
      while (slash.find()) {
        int year = Integer.parseInt(slash.group(3));
        if (slash.group(3).length() == 2) {
          year += 2000;
        }
        LocalDate date = safeDate(year, slash.group(2), slash.group(1));
        if (date != null) {
          return date;
        }
      }
    }
    return null;
  }

  private static LocalDate safeDate(int year, String month, String day) {
    if (year < 2000 || year > 2100) {
      return null;
    }
    try {
      return LocalDate.of(year, Integer.parseInt(month), Integer.parseInt(day));
    } catch (DateTimeException ex) {
      return null;
    }
  }

  static BigDecimal findTotal(List<String> lines) {
    BigDecimal total = null;
    for (String line : lines) {
      if (!TOTAL_WORD.matcher(line).find() || TOTAL_EXCLUDED.matcher(line).find()) {
        continue;
      }
      TrailingAmounts amounts = extractTrailingAmounts(line);
      if (amounts.hasNegative() || amounts.amounts().isEmpty()) {
        continue;
      }
      BigDecimal candidate = amounts.amounts().get(amounts.amounts().size() - 1);
      if (candidate.compareTo(BigDecimal.ZERO) > 0) {
        total = candidate;
      }
    }
    return total;
  }

  static String detectStoreName(List<String> lines) {
    for (String line : lines) {
      String upper = line.toUpperCase(Locale.ROOT);
      for (String known : KNOWN_STORES) {
        if (Pattern.compile("\\b" + known + "\\b").matcher(upper).find()) {
          return switch (known) {
            case "MERCADONA" -> "Mercadona";
            case "LIDL" -> "Lidl";
            case "CARREFOUR" -> "Carrefour";
            case "SPAR" -> "Spar";
            default -> null;
          };
        }
      }
    }
    return null;
  }

  static TrailingAmounts extractTrailingAmounts(String line) {
    String working = line == null ? "" : line.trim();
    List<BigDecimal> amounts = new ArrayList<>();
    boolean negative = false;
    while (!working.isEmpty() && amounts.size() < 2) {
      String candidate = stripTrailingCurrency(working).stripTrailing();
      Matcher matcher = PRICE_TOKEN_END.matcher(candidate);
      if (!matcher.find()) {
        break;
      }
      boolean isNegative =
          matcher.group("leadingSign") != null || matcher.group("trailingSign") != null;
      if (isNegative) {
        negative = true;
      }
      BigDecimal value = parseDecimal(matcher.group("value"));
      amounts.add(0, value);
      working = candidate.substring(0, matcher.start()).stripTrailing();
    }
    return new TrailingAmounts(working.strip(), amounts, negative);
  }

  private static String stripTrailingCurrency(String value) {
    String previous = value;
    String current = TRAILING_CURRENCY.matcher(previous).replaceFirst("").stripTrailing();
    while (!current.equals(previous)) {
      previous = current;
      current = TRAILING_CURRENCY.matcher(previous).replaceFirst("").stripTrailing();
    }
    return current;
  }

  static BigDecimal parseDecimal(String raw) {
    String cleaned = raw.replace("€", "").replace("EUR", "").trim();
    if (cleaned.contains(",")) {
      cleaned = cleaned.replace(".", "").replace(',', '.');
    }
    return new BigDecimal(cleaned);
  }

  static Continuation parseContinuationLine(String line) {
    if (line == null || line.isBlank()) {
      return null;
    }
    Matcher weight = WEIGHT_CONTINUATION.matcher(line.trim());
    if (weight.matches()) {
      BigDecimal quantity = parseDecimal(weight.group(1));
      Unit unit = "KG".equalsIgnoreCase(weight.group(2)) ? Unit.KG : Unit.G;
      BigDecimal unitPrice = parseDecimal(weight.group(3));
      String rest = weight.group(4) == null ? "" : weight.group(4).trim();
      if (quantity.compareTo(BigDecimal.ZERO) <= 0 || unitPrice.compareTo(BigDecimal.ZERO) < 0) {
        return null;
      }
      BigDecimal total = null;
      if (!rest.isEmpty()) {
        TrailingAmounts trailing = extractTrailingAmounts(rest);
        if (!trailing.hasNegative() && !trailing.amounts().isEmpty()) {
          total = trailing.amounts().get(trailing.amounts().size() - 1);
        }
      }
      return new Continuation(quantity, unit, unitPrice, total);
    }
    Matcher priceFirst = PRICE_X_QTY_CONTINUATION.matcher(line);
    if (priceFirst.matches()) {
      BigDecimal quantity = parseDecimal(priceFirst.group(2));
      BigDecimal unitPrice = parseDecimal(priceFirst.group(1));
      if (quantity.compareTo(BigDecimal.ZERO) <= 0 || unitPrice.compareTo(BigDecimal.ZERO) < 0) {
        return null;
      }
      return new Continuation(quantity, Unit.UNIT, unitPrice, null);
    }
    Matcher qtyFirst = QTY_X_PRICE_CONTINUATION.matcher(line);
    if (qtyFirst.matches()) {
      BigDecimal quantity = parseDecimal(qtyFirst.group(1));
      BigDecimal unitPrice = parseDecimal(qtyFirst.group(2));
      if (quantity.compareTo(BigDecimal.ZERO) <= 0 || unitPrice.compareTo(BigDecimal.ZERO) < 0) {
        return null;
      }
      return new Continuation(quantity, Unit.UNIT, unitPrice, null);
    }
    Matcher qtyParen = QTY_X_PAREN_PRICE_CONTINUATION.matcher(line);
    if (qtyParen.matches()) {
      BigDecimal quantity = parseDecimal(qtyParen.group(1));
      BigDecimal unitPrice = parseDecimal(qtyParen.group(2));
      BigDecimal total = qtyParen.group(3) == null ? null : parseDecimal(qtyParen.group(3));
      if (quantity.compareTo(BigDecimal.ZERO) <= 0
          || unitPrice.compareTo(BigDecimal.ZERO) < 0
          || (total != null && total.compareTo(BigDecimal.ZERO) <= 0)) {
        return null;
      }
      return new Continuation(quantity, Unit.UNIT, unitPrice, total);
    }
    return null;
  }

  static BigDecimal resolveTotal(BigDecimal printedTotal, Continuation continuation) {
    if (printedTotal != null && printedTotal.compareTo(BigDecimal.ZERO) > 0) {
      return printedTotal;
    }
    if (continuation == null
        || continuation.quantity() == null
        || continuation.unitPrice() == null) {
      return null;
    }
    BigDecimal computed =
        continuation
            .quantity()
            .multiply(continuation.unitPrice())
            .setScale(2, RoundingMode.HALF_UP);
    return computed.compareTo(BigDecimal.ZERO) > 0 ? computed : null;
  }

  static ParsedReceiptLine applyContinuation(
      ParsedReceiptLine previous, Continuation continuation) {
    BigDecimal total = resolveTotal(previous.totalPrice(), continuation);
    if (total == null) {
      return null;
    }
    return new ParsedReceiptLine(
        previous.rawText(),
        previous.parsedName(),
        continuation.quantity(),
        continuation.unit(),
        continuation.unitPrice(),
        total);
  }

  static ParsedReceiptLine buildLineFromPendingName(String rawLine, Continuation continuation) {
    BigDecimal total = resolveTotal(continuation.totalPrice(), continuation);
    if (total == null) {
      return null;
    }
    String name = cleanName(stripLeadingQuantity(rawLine));
    if (!isValidName(name) || isNonFoodProductName(name)) {
      return null;
    }
    return new ParsedReceiptLine(
        rawLine,
        name,
        continuation.quantity(),
        continuation.unit(),
        continuation.unitPrice(),
        total);
  }

  static ParsedReceiptLine parseProductLine(String rawLine, TrailingAmounts trailing) {
    if (trailing.hasNegative() || trailing.amounts().isEmpty()) {
      return null;
    }
    BigDecimal total = trailing.amounts().get(trailing.amounts().size() - 1);
    if (total.compareTo(BigDecimal.ZERO) <= 0) {
      return null;
    }
    BigDecimal unitPrice =
        trailing.amounts().size() >= 2
            ? trailing.amounts().get(trailing.amounts().size() - 2)
            : null;
    String remainder = trailing.remainder().strip();

    InlineContinuation inline = extractInlineContinuation(remainder);
    BigDecimal quantity;
    Unit unit;
    if (inline != null) {
      remainder = inline.name();
      quantity = inline.quantity();
      unit = inline.unit();
      unitPrice = inline.unitPrice();
    } else {
      quantity = BigDecimal.ONE;
      unit = Unit.UNIT;
      Matcher leading = LEADING_QUANTITY.matcher(remainder);
      if (leading.matches()) {
        String rest = leading.group(2).strip();
        if (HAS_LETTER.matcher(rest).find()) {
          quantity = new BigDecimal(leading.group(1));
          remainder = rest;
        }
      }
    }

    if (quantity == null
        || quantity.compareTo(BigDecimal.ZERO) <= 0
        || (unitPrice != null && unitPrice.compareTo(BigDecimal.ZERO) < 0)) {
      return null;
    }
    String name = cleanName(remainder);
    if (!isValidName(name) || isNonFoodProductName(name)) {
      return null;
    }
    return new ParsedReceiptLine(rawLine, name, quantity, unit, unitPrice, total);
  }

  private static InlineContinuation extractInlineContinuation(String remainder) {
    Matcher weight = INLINE_WEIGHT.matcher(remainder);
    if (weight.find()) {
      String name =
          (remainder.substring(0, weight.start()) + " " + remainder.substring(weight.end()))
              .strip();
      Unit unit = "KG".equalsIgnoreCase(weight.group(2)) ? Unit.KG : Unit.G;
      return new InlineContinuation(
          name, parseDecimal(weight.group(1)), unit, parseDecimal(weight.group(3)));
    }
    Matcher priceFirst = INLINE_PRICE_X_QTY.matcher(remainder);
    if (priceFirst.find()) {
      String name = remainder.substring(0, priceFirst.start()).strip();
      if (HAS_LETTER.matcher(name).find()) {
        return new InlineContinuation(
            name, parseDecimal(priceFirst.group(2)), Unit.UNIT, parseDecimal(priceFirst.group(1)));
      }
    }
    Matcher qtyFirst = INLINE_QTY_X_PRICE.matcher(remainder);
    if (qtyFirst.find()) {
      String name = remainder.substring(0, qtyFirst.start()).strip();
      if (HAS_LETTER.matcher(name).find()) {
        return new InlineContinuation(
            name, parseDecimal(qtyFirst.group(1)), Unit.UNIT, parseDecimal(qtyFirst.group(2)));
      }
    }
    return null;
  }

  private static String stripLeadingQuantity(String line) {
    Matcher matcher = LEADING_QUANTITY.matcher(line.strip());
    if (matcher.matches()) {
      String rest = matcher.group(2).strip();
      if (HAS_LETTER.matcher(rest).find()) {
        return rest;
      }
    }
    return line.strip();
  }

  private static String cleanName(String value) {
    String cleaned = value.strip().replaceAll("\\s+", " ");
    cleaned = cleaned.replaceAll("^[-*:.]+\\s*", "").replaceAll("\\s*[-*:]+$", "").strip();
    if (cleaned.length() > MAX_NAME_LENGTH) {
      cleaned = cleaned.substring(0, MAX_NAME_LENGTH).strip();
    }
    return cleaned;
  }

  private static boolean isValidName(String name) {
    return name != null && !name.isBlank() && HAS_LETTER.matcher(name).find();
  }

  private static boolean isNonFoodProductName(String name) {
    return name != null && NON_FOOD_PRODUCT.matcher(name).find();
  }

  record TrailingAmounts(String remainder, List<BigDecimal> amounts, boolean hasNegative) {}

  record Continuation(
      BigDecimal quantity, Unit unit, BigDecimal unitPrice, BigDecimal totalPrice) {}

  private record InlineContinuation(
      String name, BigDecimal quantity, Unit unit, BigDecimal unitPrice) {}
}

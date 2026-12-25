package io.github.sentyee.despensa.receipts.service;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.domain.InvalidReceiptDataException;
import io.github.sentyee.despensa.common.domain.ReceiptImmutableException;
import io.github.sentyee.despensa.common.domain.ReceiptTextMismatchException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.prices.service.PriceObservationInput;
import io.github.sentyee.despensa.prices.service.PriceObservationService;
import io.github.sentyee.despensa.receipts.api.ConfirmReceiptLineRequest;
import io.github.sentyee.despensa.receipts.api.ConfirmReceiptRequest;
import io.github.sentyee.despensa.receipts.api.CreateReceiptRequest;
import io.github.sentyee.despensa.receipts.api.ReceiptDetailResponse;
import io.github.sentyee.despensa.receipts.api.ReceiptLineInput;
import io.github.sentyee.despensa.receipts.api.ReceiptNewProductRequest;
import io.github.sentyee.despensa.receipts.api.ReceiptProductRequest;
import io.github.sentyee.despensa.receipts.api.ReceiptSummaryResponse;
import io.github.sentyee.despensa.receipts.api.UpdateReceiptRequest;
import io.github.sentyee.despensa.receipts.domain.Receipt;
import io.github.sentyee.despensa.receipts.domain.ReceiptLine;
import io.github.sentyee.despensa.receipts.domain.ReceiptStatus;
import io.github.sentyee.despensa.receipts.domain.Store;
import io.github.sentyee.despensa.receipts.mapper.ReceiptMapper;
import io.github.sentyee.despensa.receipts.repository.ReceiptLineRepository;
import io.github.sentyee.despensa.receipts.repository.ReceiptRepository;
import io.github.sentyee.despensa.receipts.repository.StoreRepository;
import io.github.sentyee.despensa.receipts.service.parser.ParsedReceipt;
import io.github.sentyee.despensa.receipts.service.parser.ParsedReceiptLine;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Casos de uso de tickets. Toda mutación bloquea primero la fila del hogar, igual que el resto de
 * módulos. El ticket nace como borrador PENDING_REVIEW; solo al confirmar se crean productos/lotes
 * (vía {@link ReceiptInventoryPort}) y observaciones de precio (vía {@link
 * PriceObservationService}). La confirmación es idempotente y los UUID de línea/lote/movimiento son
 * los del cliente para que confirm y sync no dupliquen nada en ningún orden.
 */
@Service
@Transactional
public class ReceiptService {

  private final ReceiptRepository receiptRepository;
  private final ReceiptLineRepository lineRepository;
  private final StoreRepository storeRepository;
  private final StoreService storeService;
  private final ReceiptParserSelector parserSelector;
  private final ReceiptInventoryPort inventoryPort;
  private final PriceObservationService priceObservationService;
  private final HouseholdAccess access;
  private final ReceiptMapper mapper;
  private final DatabaseClock clock;

  public ReceiptService(
      ReceiptRepository receiptRepository,
      ReceiptLineRepository lineRepository,
      StoreRepository storeRepository,
      StoreService storeService,
      ReceiptParserSelector parserSelector,
      ReceiptInventoryPort inventoryPort,
      PriceObservationService priceObservationService,
      HouseholdAccess access,
      ReceiptMapper mapper,
      DatabaseClock clock) {
    this.receiptRepository = receiptRepository;
    this.lineRepository = lineRepository;
    this.storeRepository = storeRepository;
    this.storeService = storeService;
    this.parserSelector = parserSelector;
    this.inventoryPort = inventoryPort;
    this.priceObservationService = priceObservationService;
    this.access = access;
    this.mapper = mapper;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public PagedResponse<ReceiptSummaryResponse> list(
      UUID householdId, UUID userId, ReceiptStatus status, Pageable pageable) {
    access.requireMember(householdId, userId);
    Page<Receipt> page =
        status == null
            ? receiptRepository.findByHouseholdIdAndDeletedAtIsNull(householdId, pageable)
            : receiptRepository.findByHouseholdIdAndStatusAndDeletedAtIsNull(
                householdId, status, pageable);
    Map<UUID, String> storeNames = loadStoreNames(householdId, page.getContent());
    return PagedResponse.of(
        page.map(
            receipt ->
                mapper.toSummary(
                    receipt,
                    receipt.getStoreId() == null ? null : storeNames.get(receipt.getStoreId()))));
  }

  @Transactional(readOnly = true)
  public ReceiptDetailResponse get(UUID householdId, UUID userId, UUID receiptId) {
    access.requireMember(householdId, userId);
    Receipt receipt =
        receiptRepository
            .findByIdAndHouseholdIdAndDeletedAtIsNull(receiptId, householdId)
            .orElseThrow(ResourceNotFoundException::new);
    return detailFor(receipt);
  }

  /**
   * Envía el texto OCR. Idempotente por id del cliente: mismo id y texto devuelve el ticket
   * existente sin reparsear; mismo id con texto distinto es conflicto 409.
   */
  public ReceiptDetailResponse create(UUID householdId, UUID userId, CreateReceiptRequest request) {
    access.lockAsMember(householdId, userId);
    String rawText = request.rawText();
    Receipt existing = receiptRepository.findById(request.id()).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId) || existing.getDeletedAt() != null) {
        throw new ResourceNotFoundException();
      }
      if (!existing.getRawOcrText().equals(rawText)) {
        throw new ReceiptTextMismatchException();
      }
      return detailFor(existing);
    }

    Instant now = clock.now();
    ParsedReceipt parsed = parserSelector.parse(rawText);
    Store store = null;
    if (parsed.storeName() != null && !parsed.storeName().isBlank()) {
      store = storeService.findOrCreate(householdId, parsed.storeName());
    }
    Receipt receipt =
        new Receipt(
            request.id(),
            householdId,
            store == null ? null : store.getId(),
            parsed.purchasedAt(),
            parsed.total(),
            rawText,
            parsed.parserKey(),
            userId,
            now);
    receiptRepository.saveAndFlush(receipt);

    List<ReceiptLine> lines = new ArrayList<>();
    int lineNo = 1;
    for (ParsedReceiptLine parsedLine : parsed.lines()) {
      if (parsedLine.totalPrice() == null
          || parsedLine.totalPrice().compareTo(BigDecimal.ZERO) <= 0
          || parsedLine.parsedName() == null
          || parsedLine.parsedName().isBlank()) {
        continue;
      }
      lines.add(
          new ReceiptLine(
              UUID.randomUUID(),
              receipt.getId(),
              lineNo++,
              parsedLine.rawText(),
              parsedLine.parsedName().strip(),
              parsedLine.quantity(),
              parsedLine.unit(),
              parsedLine.unitPrice(),
              parsedLine.totalPrice(),
              null,
              userId,
              now));
    }
    if (!lines.isEmpty()) {
      lineRepository.saveAll(lines);
    }
    return detailFor(receipt);
  }

  /** Guarda correcciones del borrador; un ticket confirmado es inmutable (409). */
  public ReceiptDetailResponse update(
      UUID householdId, UUID userId, UUID receiptId, UpdateReceiptRequest request) {
    access.lockAsMember(householdId, userId);
    Receipt receipt = requireActive(householdId, receiptId);
    if (receipt.getStatus() == ReceiptStatus.CONFIRMED) {
      throw new ReceiptImmutableException();
    }
    Instant now = clock.now();

    boolean replaceStore = request.storeId() != null || request.storeName() != null;
    UUID newStoreId = null;
    if (replaceStore) {
      newStoreId =
          storeService.resolve(householdId, request.storeId(), request.storeName()).getId();
    }
    if (request.purchasedAt() != null) {
      validatePurchasedAt(householdId, userId, request.purchasedAt());
    }
    if (request.total() != null && request.total().compareTo(BigDecimal.ZERO) <= 0) {
      throw new InvalidReceiptDataException("total");
    }
    if (request.lines() != null) {
      List<LineData> data = new ArrayList<>();
      for (ReceiptLineInput input : request.lines()) {
        UUID matchedProductId = input.matchedProductId();
        if (matchedProductId != null) {
          inventoryPort.requireActiveProduct(householdId, matchedProductId);
        }
        data.add(
            new LineData(
                input.id(),
                input.rawText(),
                input.parsedName(),
                input.quantity(),
                input.unit(),
                input.unitPrice(),
                input.totalPrice(),
                matchedProductId));
      }
      replaceLines(householdId, userId, receiptId, data, now);
    }
    receipt.updateDraftFields(
        replaceStore,
        newStoreId,
        request.purchasedAt() != null,
        request.purchasedAt(),
        request.total() != null,
        request.total(),
        userId,
        now);
    receiptRepository.save(receipt);
    return detailFor(receipt);
  }

  /**
   * Confirma el ticket en una sola transacción: resuelve/crea productos, crea/verifica lotes con su
   * movimiento ADD de cliente, guarda las líneas definitivas y registra una observación por línea.
   * Si el ticket ya estaba confirmado devuelve 200 sin aplicar nada.
   */
  public ReceiptDetailResponse confirm(
      UUID householdId, UUID userId, UUID receiptId, ConfirmReceiptRequest request) {
    access.lockAsMember(householdId, userId);
    Receipt receipt = requireActive(householdId, receiptId);
    if (receipt.getStatus() == ReceiptStatus.CONFIRMED) {
      return detailFor(receipt);
    }
    if (request.storeId() == null && request.storeName() == null) {
      throw new InvalidReceiptDataException("storeId");
    }
    validatePurchasedAt(householdId, userId, request.purchasedAt());
    if (request.total() == null || request.total().compareTo(BigDecimal.ZERO) <= 0) {
      throw new InvalidReceiptDataException("total");
    }
    if (request.lines() == null || request.lines().isEmpty()) {
      throw new InvalidReceiptDataException("lines");
    }
    Store store = storeService.resolve(householdId, request.storeId(), request.storeName());
    Instant now = clock.now();

    List<LineData> lineData = new ArrayList<>();
    Set<UUID> seenLineIds = new HashSet<>();
    int index = 0;
    for (ConfirmReceiptLineRequest line : request.lines()) {
      String prefix = "lines[" + index + "]";
      if (line.id() != null && !seenLineIds.add(line.id())) {
        throw new InvalidReceiptDataException("lines");
      }
      ReceiptInventoryPort.ProductInfo product =
          resolveProduct(householdId, userId, line.product(), prefix);
      if (line.lot().state() != ItemState.SEALED) {
        throw new InvalidReceiptDataException(prefix + ".lot.state");
      }
      if (line.lot().unit() != product.defaultUnit()) {
        throw new InvalidReceiptDataException(prefix + ".lot.unit");
      }
      inventoryPort.ensurePurchasedLot(
          householdId,
          userId,
          new ReceiptInventoryPort.PurchasedLotCommand(
              line.lot().id(),
              line.lot().movementId(),
              product.id(),
              line.lot().quantity(),
              line.lot().unit(),
              line.lot().location(),
              line.lot().purchasedOn(),
              line.lot().printedExpiry(),
              line.lot().expiresOn(),
              line.lot().expirySource()));
      lineData.add(
          new LineData(
              line.id(),
              line.rawText(),
              line.parsedName(),
              line.quantity(),
              line.unit(),
              line.unitPrice(),
              line.totalPrice(),
              product.id()));
      index++;
    }

    List<ReceiptLine> savedLines = replaceLines(householdId, userId, receiptId, lineData, now);
    receipt.confirm(store.getId(), request.purchasedAt(), request.total(), userId, now);
    receiptRepository.saveAndFlush(receipt);

    List<PriceObservationInput> observations =
        savedLines.stream()
            .map(
                line ->
                    new PriceObservationInput(
                        line.getId(),
                        line.getMatchedProductId(),
                        line.getQuantity(),
                        line.getUnit(),
                        line.getUnitPrice(),
                        line.getTotalPrice()))
            .toList();
    priceObservationService.recordConfirmedLines(
        householdId, store.getId(), request.purchasedAt(), observations);
    return detailFor(receipt);
  }

  /** Borrado lógico; si estaba confirmado elimina también sus observaciones de precio. */
  public void delete(UUID householdId, UUID userId, UUID receiptId) {
    access.lockAsMember(householdId, userId);
    Receipt receipt = requireActive(householdId, receiptId);
    Instant now = clock.now();
    if (receipt.getStatus() == ReceiptStatus.CONFIRMED) {
      List<UUID> lineIds =
          lineRepository.findByReceiptIdOrderByLineNoAsc(receiptId).stream()
              .map(ReceiptLine::getId)
              .toList();
      priceObservationService.deleteForReceiptLines(householdId, lineIds);
    }
    receipt.softDelete(now);
    receiptRepository.save(receipt);
  }

  private ReceiptInventoryPort.ProductInfo resolveProduct(
      UUID householdId, UUID userId, ReceiptProductRequest product, String prefix) {
    boolean hasExisting = product.productId() != null;
    boolean hasNew = product.newProduct() != null;
    if (hasExisting == hasNew) {
      throw new InvalidReceiptDataException(prefix + ".product");
    }
    if (hasExisting) {
      return inventoryPort.requireActiveProduct(householdId, product.productId());
    }
    ReceiptNewProductRequest candidate = product.newProduct();
    return inventoryPort.ensureProduct(
        householdId,
        userId,
        new ReceiptInventoryPort.NewProductCommand(
            candidate.id(),
            candidate.catalogFoodId(),
            candidate.name(),
            candidate.barcode(),
            candidate.foodGroup(),
            candidate.defaultUnit(),
            candidate.isPriority(),
            candidate.minQuantity()));
  }

  /**
   * Sustituye las líneas del ticket por la lista deseada preservando los UUID existentes. Usa
   * números de línea temporales altos para que un reordenamiento no choque con el índice único.
   */
  private List<ReceiptLine> replaceLines(
      UUID householdId, UUID userId, UUID receiptId, List<LineData> data, Instant now) {
    List<ReceiptLine> existing = lineRepository.findByReceiptIdOrderByLineNoAsc(receiptId);
    Map<UUID, ReceiptLine> existingById = new HashMap<>();
    for (ReceiptLine line : existing) {
      existingById.put(line.getId(), line);
    }
    Set<UUID> requestedIds = new HashSet<>();
    for (LineData line : data) {
      if (line.id() != null && !requestedIds.add(line.id())) {
        throw new InvalidReceiptDataException("lines");
      }
    }
    for (LineData line : data) {
      if (line.id() != null && !existingById.containsKey(line.id())) {
        ReceiptLine other = lineRepository.findById(line.id()).orElse(null);
        if (other != null) {
          throw new ResourceNotFoundException();
        }
      }
    }

    int temporaryLineNo = 1_000_000;
    List<ReceiptLine> retained = new ArrayList<>();
    for (ReceiptLine line : existing) {
      if (requestedIds.contains(line.getId())) {
        line.changeLineNo(temporaryLineNo++, userId, now);
        retained.add(line);
      }
    }
    if (!retained.isEmpty()) {
      lineRepository.saveAllAndFlush(retained);
    }
    List<ReceiptLine> removed =
        existing.stream().filter(line -> !requestedIds.contains(line.getId())).toList();
    if (!removed.isEmpty()) {
      lineRepository.deleteAll(removed);
      lineRepository.flush();
    }

    int lineNo = 1;
    List<ReceiptLine> saved = new ArrayList<>();
    for (LineData desired : data) {
      ReceiptLine line = desired.id() == null ? null : existingById.get(desired.id());
      UUID id = desired.id() == null ? UUID.randomUUID() : desired.id();
      String rawText =
          desired.rawText() != null ? desired.rawText() : (line == null ? null : line.getRawText());
      if (line == null) {
        line =
            new ReceiptLine(
                id,
                receiptId,
                lineNo,
                rawText,
                desired.parsedName().strip(),
                desired.quantity(),
                desired.unit(),
                desired.unitPrice(),
                desired.totalPrice(),
                desired.matchedProductId(),
                userId,
                now);
      } else {
        line.replaceDetails(
            lineNo,
            rawText,
            desired.parsedName().strip(),
            desired.quantity(),
            desired.unit(),
            desired.unitPrice(),
            desired.totalPrice(),
            desired.matchedProductId(),
            userId,
            now);
      }
      saved.add(line);
      lineNo++;
    }
    lineRepository.saveAllAndFlush(saved);
    return saved;
  }

  private Receipt requireActive(UUID householdId, UUID receiptId) {
    return receiptRepository
        .findByIdAndHouseholdIdAndDeletedAtIsNull(receiptId, householdId)
        .orElseThrow(ResourceNotFoundException::new);
  }

  private void validatePurchasedAt(UUID householdId, UUID userId, LocalDate purchasedAt) {
    if (purchasedAt == null) {
      throw new InvalidReceiptDataException("purchasedAt");
    }
    ZoneId zone = ZoneId.of(access.requireMemberHousehold(householdId, userId).getTimezone());
    if (purchasedAt.isAfter(LocalDate.now(zone))) {
      throw new InvalidReceiptDataException("purchasedAt");
    }
  }

  private ReceiptDetailResponse detailFor(Receipt receipt) {
    List<ReceiptLine> lines = lineRepository.findByReceiptIdOrderByLineNoAsc(receipt.getId());
    String storeName =
        receipt.getStoreId() == null
            ? null
            : storeRepository
                .findByIdAndHouseholdId(receipt.getStoreId(), receipt.getHouseholdId())
                .map(Store::getName)
                .orElse(null);
    return mapper.toDetail(receipt, storeName, lines);
  }

  private Map<UUID, String> loadStoreNames(UUID householdId, List<Receipt> receipts) {
    Set<UUID> storeIds =
        receipts.stream()
            .map(Receipt::getStoreId)
            .filter(java.util.Objects::nonNull)
            .collect(Collectors.toSet());
    if (storeIds.isEmpty()) {
      return Map.of();
    }
    return storeRepository.findByHouseholdIdAndIdIn(householdId, storeIds).stream()
        .collect(Collectors.toMap(Store::getId, Store::getName));
  }

  private record LineData(
      UUID id,
      String rawText,
      String parsedName,
      BigDecimal quantity,
      Unit unit,
      BigDecimal unitPrice,
      BigDecimal totalPrice,
      UUID matchedProductId) {}
}

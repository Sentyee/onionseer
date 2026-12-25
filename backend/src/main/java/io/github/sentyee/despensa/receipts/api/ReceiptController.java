package io.github.sentyee.despensa.receipts.api;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.receipts.domain.ReceiptStatus;
import io.github.sentyee.despensa.receipts.service.ReceiptService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Tickets de compra del hogar (cualquier miembro; hogar o recurso ajeno 404). */
@RestController
@RequestMapping("/api/v1/households/{householdId}/receipts")
public class ReceiptController {

  private static final int MAX_PAGE_SIZE = 100;

  private final ReceiptService receiptService;
  private final CurrentUser currentUser;

  public ReceiptController(ReceiptService receiptService, CurrentUser currentUser) {
    this.receiptService = receiptService;
    this.currentUser = currentUser;
  }

  @PostMapping
  public ReceiptDetailResponse create(
      @PathVariable UUID householdId, @Valid @RequestBody CreateReceiptRequest request) {
    return receiptService.create(householdId, currentUser.id(), request);
  }

  @GetMapping
  public PagedResponse<ReceiptSummaryResponse> list(
      @PathVariable UUID householdId,
      @RequestParam(required = false) ReceiptStatus status,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return receiptService.list(
        householdId,
        currentUser.id(),
        status,
        PageRequest.of(
            Math.max(page, 0),
            Math.min(Math.max(size, 1), MAX_PAGE_SIZE),
            Sort.by("createdAt").descending().and(Sort.by("id").descending())));
  }

  @GetMapping("/{receiptId}")
  public ReceiptDetailResponse get(@PathVariable UUID householdId, @PathVariable UUID receiptId) {
    return receiptService.get(householdId, currentUser.id(), receiptId);
  }

  @PutMapping("/{receiptId}")
  public ReceiptDetailResponse update(
      @PathVariable UUID householdId,
      @PathVariable UUID receiptId,
      @Valid @RequestBody UpdateReceiptRequest request) {
    return receiptService.update(householdId, currentUser.id(), receiptId, request);
  }

  @PostMapping("/{receiptId}/confirm")
  public ReceiptDetailResponse confirm(
      @PathVariable UUID householdId,
      @PathVariable UUID receiptId,
      @Valid @RequestBody ConfirmReceiptRequest request) {
    return receiptService.confirm(householdId, currentUser.id(), receiptId, request);
  }

  @DeleteMapping("/{receiptId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@PathVariable UUID householdId, @PathVariable UUID receiptId) {
    receiptService.delete(householdId, currentUser.id(), receiptId);
  }
}

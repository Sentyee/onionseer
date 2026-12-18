package io.github.sentyee.despensa.inventory.api;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.inventory.service.ProductService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/households/{householdId}/products")
public class ProductController {

  private static final int MAX_PAGE_SIZE = 100;

  private final ProductService productService;
  private final CurrentUser currentUser;

  public ProductController(ProductService productService, CurrentUser currentUser) {
    this.productService = productService;
    this.currentUser = currentUser;
  }

  @GetMapping
  public PagedResponse<ProductResponse> list(
      @PathVariable UUID householdId,
      @RequestParam(required = false) String q,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return productService.list(householdId, currentUser.id(), q, pageRequest(page, size));
  }

  @PutMapping("/{productId}")
  public ProductResponse upsert(
      @PathVariable UUID householdId,
      @PathVariable UUID productId,
      @Valid @RequestBody UpsertProductRequest request) {
    return productService.upsert(householdId, currentUser.id(), productId, request);
  }

  @DeleteMapping("/{productId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@PathVariable UUID householdId, @PathVariable UUID productId) {
    productService.delete(householdId, currentUser.id(), productId);
  }

  private PageRequest pageRequest(int page, int size) {
    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
    return PageRequest.of(safePage, safeSize, Sort.by("name").ascending());
  }
}

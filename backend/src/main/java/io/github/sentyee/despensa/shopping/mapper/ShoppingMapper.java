package io.github.sentyee.despensa.shopping.mapper;

import io.github.sentyee.despensa.shopping.api.ShoppingItemResponse;
import io.github.sentyee.despensa.shopping.domain.ShoppingItem;
import org.springframework.stereotype.Component;

/** Traduce las entidades del módulo shopping a los DTO de su API. */
@Component
public class ShoppingMapper {

  public ShoppingItemResponse toResponse(ShoppingItem item) {
    return new ShoppingItemResponse(
        item.getId(),
        item.getProductId(),
        item.getName(),
        item.getQuantity(),
        item.getUnit(),
        item.getSource(),
        item.getStatus(),
        item.getAddedBy(),
        item.getBoughtBy(),
        item.getBoughtAt(),
        item.getCreatedAt(),
        item.getUpdatedAt(),
        item.getDeletedAt());
  }
}

package io.github.sentyee.despensa.common.api;

import java.util.List;
import org.springframework.data.domain.Page;

/**
 * Envoltorio propio para los listados paginados. Evita serializar directamente PageImpl (que Spring
 * Boot desaconseja) y deja una forma JSON estable: content, page, size, totalElements y totalPages.
 */
public record PagedResponse<T>(
    List<T> content, int page, int size, long totalElements, int totalPages) {

  public static <T> PagedResponse<T> of(Page<T> page) {
    return new PagedResponse<>(
        page.getContent(),
        page.getNumber(),
        page.getSize(),
        page.getTotalElements(),
        page.getTotalPages());
  }
}

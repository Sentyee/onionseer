package io.github.sentyee.despensa.catalog.repository;

import io.github.sentyee.despensa.catalog.domain.FoodCatalog;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface FoodCatalogRepository extends JpaRepository<FoodCatalog, UUID> {

  List<FoodCatalog> findAllByOrderByNameEsAsc();
}

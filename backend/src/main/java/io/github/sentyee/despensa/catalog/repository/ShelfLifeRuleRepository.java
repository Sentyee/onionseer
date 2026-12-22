package io.github.sentyee.despensa.catalog.repository;

import io.github.sentyee.despensa.catalog.domain.ShelfLifeRule;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ShelfLifeRuleRepository extends JpaRepository<ShelfLifeRule, UUID> {

  List<ShelfLifeRule> findAllByOrderByUpdatedAtAscIdAsc();

  List<ShelfLifeRule> findByUpdatedAtAfterOrderByUpdatedAtAscIdAsc(Instant since);
}

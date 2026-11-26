package io.github.sentyee.despensa.users.repository;

import io.github.sentyee.despensa.users.domain.UserDietaryProfile;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserDietaryProfileRepository extends JpaRepository<UserDietaryProfile, UUID> {}

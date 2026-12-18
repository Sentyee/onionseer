package io.github.sentyee.despensa.users.service;

import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.households.service.HouseholdService;
import io.github.sentyee.despensa.users.domain.User;
import io.github.sentyee.despensa.users.repository.UserRepository;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Borrado de cuenta. Orquesta dos módulos dentro de una única transacción: primero desvincula al
 * usuario de sus hogares (con las reglas del único ADMIN / único miembro) y después borra su fila
 * de users. Las FK ON DELETE CASCADE de Flyway eliminan en la misma transacción sus refresh tokens,
 * perfil dietético, dispositivos y membresías restantes, con lo que todas sus sesiones quedan
 * invalidadas sin un UPDATE redundante. Si algún hogar bloquea el borrado (409), el rollback deja
 * todo intacto, incluidos los tokens.
 */
@Service
@Transactional
public class AccountDeletionService {

  private final UserRepository userRepository;
  private final HouseholdService householdService;

  public AccountDeletionService(UserRepository userRepository, HouseholdService householdService) {
    this.userRepository = userRepository;
    this.householdService = householdService;
  }

  public void deleteAccount(UUID userId) {
    User user = userRepository.findById(userId).orElseThrow(ResourceNotFoundException::new);
    householdService.detachUserForDeletion(userId);
    userRepository.delete(user);
  }
}

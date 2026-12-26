package io.github.sentyee.despensa.users.service;

import io.github.sentyee.despensa.common.domain.DuplicateEmailException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.users.domain.User;
import io.github.sentyee.despensa.users.domain.UserDietaryProfile;
import io.github.sentyee.despensa.users.repository.UserDietaryProfileRepository;
import io.github.sentyee.despensa.users.repository.UserRepository;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Casos de uso de la cuenta. El módulo auth llama a este servicio, nunca al repositorio. */
@Service
@Transactional
public class UsersService {

  private final UserRepository userRepository;
  private final UserDietaryProfileRepository profileRepository;
  private final PasswordEncoder passwordEncoder;

  public UsersService(
      UserRepository userRepository,
      UserDietaryProfileRepository profileRepository,
      PasswordEncoder passwordEncoder) {
    this.userRepository = userRepository;
    this.profileRepository = profileRepository;
    this.passwordEncoder = passwordEncoder;
  }

  public User create(String email, String rawPassword, String displayName, String locale) {
    String normalized = normalize(email);
    if (userRepository.existsByEmail(normalized)) {
      throw new DuplicateEmailException();
    }
    User user =
        new User(
            normalized,
            passwordEncoder.encode(rawPassword),
            displayName,
            locale == null ? "es" : locale);
    return userRepository.save(user);
  }

  @Transactional(readOnly = true)
  public Optional<User> findByEmail(String email) {
    return userRepository.findByEmail(normalize(email));
  }

  @Transactional(readOnly = true)
  public User getById(UUID id) {
    return userRepository.findById(id).orElseThrow(ResourceNotFoundException::new);
  }

  public User updateProfile(UUID userId, String displayName, String locale) {
    User user = getById(userId);
    if (displayName != null || locale != null) {
      user.updateProfile(
          displayName == null ? user.getDisplayName() : displayName,
          locale == null ? user.getLocale() : locale);
      userRepository.save(user);
    }
    return user;
  }

  /** Actualiza la contraseña con hash BCrypt (lo usa la recuperación de contraseña). */
  public void updatePassword(UUID userId, String rawPassword) {
    User user = getById(userId);
    user.updatePasswordHash(passwordEncoder.encode(rawPassword));
    userRepository.save(user);
  }

  @Transactional(readOnly = true)
  public UserDietaryProfile getDietaryProfile(UUID userId) {
    return profileRepository
        .findById(userId)
        .orElseGet(() -> new UserDietaryProfile(userId, null, List.of()));
  }

  public UserDietaryProfile saveDietaryProfile(
      UUID userId, String dietType, List<String> allergies) {
    getById(userId); // comprueba que el usuario existe antes de escribir la FK
    UserDietaryProfile profile =
        profileRepository
            .findById(userId)
            .map(
                existing -> {
                  existing.update(dietType, allergies);
                  return existing;
                })
            .orElseGet(() -> new UserDietaryProfile(userId, dietType, allergies));
    return profileRepository.save(profile);
  }

  private String normalize(String email) {
    return email.trim().toLowerCase(Locale.ROOT);
  }
}

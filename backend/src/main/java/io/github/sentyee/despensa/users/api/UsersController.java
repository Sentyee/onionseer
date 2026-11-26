package io.github.sentyee.despensa.users.api;

import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.users.domain.User;
import io.github.sentyee.despensa.users.domain.UserDietaryProfile;
import io.github.sentyee.despensa.users.mapper.UserMapper;
import io.github.sentyee.despensa.users.service.UsersService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/users")
public class UsersController {

  private final UsersService usersService;
  private final UserMapper mapper;
  private final CurrentUser currentUser;

  public UsersController(UsersService usersService, UserMapper mapper, CurrentUser currentUser) {
    this.usersService = usersService;
    this.mapper = mapper;
    this.currentUser = currentUser;
  }

  @GetMapping("/me")
  public UserResponse me() {
    User user = usersService.getById(currentUser.id());
    return mapper.toUserResponse(user);
  }

  @PatchMapping("/me")
  public UserResponse updateMe(@Valid @RequestBody UpdateUserRequest request) {
    User user =
        usersService.updateProfile(currentUser.id(), request.displayName(), request.locale());
    return mapper.toUserResponse(user);
  }

  @PutMapping("/me/dietary-profile")
  public DietaryProfileResponse saveDietaryProfile(
      @Valid @RequestBody DietaryProfileRequest request) {
    UserDietaryProfile profile =
        usersService.saveDietaryProfile(currentUser.id(), request.dietType(), request.allergies());
    return mapper.toProfileResponse(profile);
  }
}

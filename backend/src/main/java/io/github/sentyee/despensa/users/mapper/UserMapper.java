package io.github.sentyee.despensa.users.mapper;

import io.github.sentyee.despensa.users.api.DietaryProfileResponse;
import io.github.sentyee.despensa.users.api.UserResponse;
import io.github.sentyee.despensa.users.domain.User;
import io.github.sentyee.despensa.users.domain.UserDietaryProfile;
import org.mapstruct.Mapper;

@Mapper(componentModel = "spring")
public interface UserMapper {

  UserResponse toUserResponse(User user);

  DietaryProfileResponse toProfileResponse(UserDietaryProfile profile);
}

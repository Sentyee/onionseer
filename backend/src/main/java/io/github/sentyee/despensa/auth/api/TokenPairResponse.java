package io.github.sentyee.despensa.auth.api;

/** {@code expiresIn} se expresa en segundos para que el cliente pueda programar el refresh. */
public record TokenPairResponse(
    String accessToken, String refreshToken, long expiresIn, String tokenType) {

  public TokenPairResponse(String accessToken, String refreshToken, long expiresIn) {
    this(accessToken, refreshToken, expiresIn, "Bearer");
  }
}

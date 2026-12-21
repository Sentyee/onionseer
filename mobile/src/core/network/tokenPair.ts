export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Segundos de vida del access token (lo envía el backend). */
  expiresIn: number;
  tokenType?: string;
}

/** Valida la respuesta de /auth/login, /register y /refresh. */
export function parseTokenPair(value: unknown): TokenPair {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Respuesta de tokens inválida');
  }
  const record = value as Record<string, unknown>;
  const { accessToken, refreshToken, expiresIn, tokenType } = record;
  if (
    typeof accessToken !== 'string' ||
    accessToken.length === 0 ||
    typeof refreshToken !== 'string' ||
    refreshToken.length === 0 ||
    typeof expiresIn !== 'number' ||
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0
  ) {
    throw new Error('Respuesta de tokens inválida');
  }
  return {
    accessToken,
    refreshToken,
    expiresIn,
    tokenType: typeof tokenType === 'string' ? tokenType : undefined,
  };
}

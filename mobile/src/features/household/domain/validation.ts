export function validateHouseholdName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return 'validation.householdNameRequired';
  }
  if (trimmed.length > 100) {
    return 'validation.householdNameLength';
  }
  return null;
}

export function validateJoinCode(code: string): string | null {
  const trimmed = code.trim();
  if (trimmed.length === 0) {
    return 'validation.joinCodeRequired';
  }
  if (trimmed.length > 32) {
    return 'validation.joinCodeLength';
  }
  return null;
}

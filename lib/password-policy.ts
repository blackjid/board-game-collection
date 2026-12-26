// Dependency-free so client components can use it too
// Rules for NEW passwords only: login accepts whatever was set before

export const MIN_PASSWORD_LENGTH = 10;
/** bcrypt silently ignores everything past this */
const MAX_PASSWORD_BYTES = 72;

export function passwordError(password: unknown): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return `Password must be at most ${MAX_PASSWORD_BYTES} bytes (accented letters and emoji count double or more)`;
  }
  return null;
}

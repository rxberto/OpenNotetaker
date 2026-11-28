/** Case-insensitive check against ALLOWED_EMAILS (already normalized to lower case). */
export function isEmailAllowed(email: string | null | undefined, allowed: readonly string[]) {
  if (!email) return false;
  return allowed.includes(email.trim().toLowerCase());
}

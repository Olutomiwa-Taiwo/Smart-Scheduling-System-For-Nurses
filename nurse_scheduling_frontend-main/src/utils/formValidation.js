/** Shared client-side validation rules mirror the application's current backend contract. */
export const MIN_PASSWORD_LENGTH = 6;

/** @returns {boolean} Whether a value has a basic email-address format. */
export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/**
 * Password Policy & Complexity Verification (P1-05)
 */

const COMMON_BREACHED_PASSWORDS = new Set([
  'password123',
  'password1234',
  'password12345',
  'admin12345',
  'admin123456',
  '1234567890',
  '12345678901',
  'qwerty1234',
  'qwerty12345',
  'letmein123',
  'welcome123',
  'natstone123',
  'realestate123'
]);

/**
 * Validates a password against production security requirements:
 * - Minimum 10 characters
 * - At least one letter (a-z, A-Z)
 * - At least one digit (0-9) or special symbol
 * - Not in the list of commonly compromised / breached passwords
 *
 * @param {string} password
 * @returns {{ valid: boolean, error?: string }}
 */
export function validatePasswordStrength(password) {
  if (!password || typeof password !== 'string') {
    return { valid: false, error: 'Password is required' };
  }

  if (password.length < 10) {
    return { valid: false, error: 'Password must be at least 10 characters long' };
  }

  if (password.length > 128) {
    return { valid: false, error: 'Password must not exceed 128 characters' };
  }

  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigitOrSymbol = /[\d!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);

  if (!hasLetter || !hasDigitOrSymbol) {
    return {
      valid: false,
      error: 'Password must contain at least one letter and at least one number or symbol'
    };
  }

  const normalized = password.toLowerCase().trim();
  if (COMMON_BREACHED_PASSWORDS.has(normalized)) {
    return {
      valid: false,
      error: 'This password is too common or known to have been compromised. Please choose a more secure password.'
    };
  }

  return { valid: true };
}

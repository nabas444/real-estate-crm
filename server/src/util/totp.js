import crypto from 'crypto';

// Base32 RFC 4648 alphabet
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Encode a buffer to Base32 string
 */
export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Decode a Base32 string to buffer
 */
export function base32Decode(str) {
  const cleaned = str.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;

    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Compute RFC 6238 TOTP code for a given secret at a specific counter step
 */
function computeTotpCode(secretBuffer, counter) {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', secretBuffer);
  hmac.update(counterBuffer);
  const digest = hmac.digest();

  // Dynamic truncation
  const offset = digest[digest.length - 1] & 0xf;
  const code = (
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)
  ) % 1000000;

  return code.toString().padStart(6, '0');
}

/**
 * Generate a new random Base32 secret for TOTP setup
 */
export function generateTotpSecret(length = 20) {
  const buffer = crypto.randomBytes(length);
  return base32Encode(buffer);
}

/**
 * Generate standard otpauth:// URI for QR code integration
 */
export function generateOtpauthUri({ secret, accountName, issuer = 'Real Estate CRM' }) {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const encIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Verify a 6-digit TOTP code against a Base32 secret with window drift tolerance [-1, 0, +1]
 */
export function verifyTotpCode(secret, code, stepSeconds = 30, window = 1) {
  if (!secret || !code) return false;
  const normalizedCode = String(code).trim();
  if (normalizedCode.length !== 6 || !/^\d{6}$/.test(normalizedCode)) {
    return false;
  }

  try {
    const secretBuffer = base32Decode(secret);
    const currentStep = Math.floor(Date.now() / 1000 / stepSeconds);

    for (let offset = -window; offset <= window; offset++) {
      const expectedCode = computeTotpCode(secretBuffer, currentStep + offset);
      if (crypto.timingSafeEqual(Buffer.from(expectedCode), Buffer.from(normalizedCode))) {
        return true;
      }
    }
  } catch (_) {
    return false;
  }

  return false;
}

/**
 * Generate a set of random backup codes (e.g. 10 codes, 8 characters each)
 */
export function generateBackupCodes(count = 10) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase(); // 8 characters
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

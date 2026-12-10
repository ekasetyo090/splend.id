const encoder = new TextEncoder();

export const PASSWORD_HASH_PREFIX = "pbkdf2_sha256";
export const DEFAULT_PBKDF2_ITERATIONS = 100_000;
export const PASSWORD_SALT_BYTES = 16;
export const PASSWORD_HASH_BYTES = 32;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

/**
 * Computes a lowercase hex SHA-256 digest using Web Crypto API.
 */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Computes a lowercase hex HMAC-SHA256 signature using Web Crypto API.
 */
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

/**
 * Generates a cryptographically secure random token (256-bit hex string by default).
 */
export function generateSecureToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Generates a cryptographically uniform 6-digit numeric OTP code (000000–999999).
 */
export function generateOtpCode(): string {
  const maxValid = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    const value = buf[0]!;
    if (value < maxValid) {
      return String(value % 1_000_000).padStart(6, "0");
    }
  }
}

/**
 * Constant-time string comparison by hashing both inputs to fixed-length SHA-256 digests first.
 */
export async function timingSafeEqualStrings(a: string, b: string): Promise<boolean> {
  const [bufA, bufB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: ArrayBufferView | ArrayBuffer, b: ArrayBufferView | ArrayBuffer) => boolean;
  };
  if (typeof subtle.timingSafeEqual === "function") {
    return subtle.timingSafeEqual(bufA, bufB);
  }
  const viewA = new Uint8Array(bufA);
  const viewB = new Uint8Array(bufB);
  let diff = 0;
  for (let i = 0; i < viewA.length; i++) {
    diff |= (viewA[i] ?? 0) ^ (viewB[i] ?? 0);
  }
  return diff === 0;
}

async function derivePbkdf2Sha256(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt as BufferSource,
      iterations,
    },
    keyMaterial,
    PASSWORD_HASH_BYTES * 8,
  );
  return new Uint8Array(derivedBits);
}

/**
 * Hashes a password with Web Crypto PBKDF2-SHA256 using a random 16-byte salt.
 * Stored format: pbkdf2_sha256$<iterations>$<saltHex>$<hashHex>
 */
export async function hashPassword(
  password: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS,
): Promise<string> {
  if (!Number.isInteger(iterations) || iterations < DEFAULT_PBKDF2_ITERATIONS) {
    throw new Error(
      `PBKDF2 iterations must be an integer >= ${DEFAULT_PBKDF2_ITERATIONS}`,
    );
  }
  const salt = new Uint8Array(PASSWORD_SALT_BYTES);
  crypto.getRandomValues(salt);
  const hash = await derivePbkdf2Sha256(password, salt, iterations);
  return `${PASSWORD_HASH_PREFIX}$${iterations}$${bytesToHex(salt)}$${bytesToHex(hash)}`;
}

/**
 * Verifies a plaintext password against a stored pbkdf2_sha256 hash using constant-time comparison.
 */
export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4) {
    return false;
  }

  const [prefix, iterStr, saltHex, expectedHex] = parts;
  if (prefix !== PASSWORD_HASH_PREFIX || !iterStr || !saltHex || !expectedHex) {
    return false;
  }

  if (!/^\d+$/.test(iterStr)) {
    return false;
  }
  const iterations = Number.parseInt(iterStr, 10);
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < DEFAULT_PBKDF2_ITERATIONS ||
    iterations > 1_000_000
  ) {
    return false;
  }

  if (
    saltHex.length !== PASSWORD_SALT_BYTES * 2 ||
    expectedHex.length !== PASSWORD_HASH_BYTES * 2
  ) {
    return false;
  }

  const salt = hexToBytes(saltHex);
  const expectedBytes = hexToBytes(expectedHex);
  if (!salt || !expectedBytes) {
    return false;
  }

  const derived = await derivePbkdf2Sha256(password, salt, iterations);
  return timingSafeEqualStrings(bytesToHex(derived), expectedHex.toLowerCase());
}

/**
 * Generates an RFC 7636 PKCE code_verifier (43-128 base64url characters).
 */
export function generateCodeVerifier(byteLength = 32): string {
  if (!Number.isInteger(byteLength) || byteLength < 32 || byteLength > 96) {
    throw new Error("PKCE code_verifier byteLength must be between 32 and 96");
  }
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Computes an RFC 7636 PKCE S256 code_challenge from a code_verifier.
 */
export async function computeCodeChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

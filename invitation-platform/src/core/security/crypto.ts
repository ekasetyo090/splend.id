const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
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
 * Generates a 6-digit numeric OTP string using rejection sampling on crypto.getRandomValues.
 */
export function generateOtpCode(): string {
  const buffer = new Uint32Array(1);
  const maxUnbiased = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
  let value: number;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0] ?? 0;
  } while (value >= maxUnbiased);
  return String(value % 1_000_000).padStart(6, "0");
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

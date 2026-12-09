export const SLUG_REGEX = /^[a-z0-9-]{3,60}$/;

export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "admin",
  "api",
  "app",
  "assets",
  "auth",
  "checkout",
  "dashboard",
  "demo",
  "health",
  "login",
  "logout",
  "pricing",
  "public",
  "register",
  "robots",
  "sitemap",
  "static",
  "templates",
  "u",
  "webhooks",
  "www",
]);

export type SlugValidationResult =
  | { valid: true; slug: string }
  | { valid: false; reason: string };

/**
 * Validates an invitation URL slug against format rules and reserved system routes.
 */
export function validateSlug(rawSlug: string): SlugValidationResult {
  if (typeof rawSlug !== "string") {
    return { valid: false, reason: "Slug harus berupa teks." };
  }

  if (rawSlug.length < 3 || rawSlug.length > 60) {
    return {
      valid: false,
      reason: "Slug harus memiliki panjang antara 3 hingga 60 karakter.",
    };
  }

  if (!SLUG_REGEX.test(rawSlug)) {
    return {
      valid: false,
      reason: "Slug hanya boleh mengandung huruf kecil, angka, dan tanda hubung (-).",
    };
  }

  if (rawSlug.startsWith("-") || rawSlug.endsWith("-") || rawSlug.includes("--")) {
    return {
      valid: false,
      reason: "Slug tidak boleh diawali/diakhiri tanda hubung atau memiliki tanda hubung ganda.",
    };
  }

  if (RESERVED_SLUGS.has(rawSlug)) {
    return {
      valid: false,
      reason: `Slug "${rawSlug}" tidak tersedia karena dicadangkan oleh sistem.`,
    };
  }

  return { valid: true, slug: rawSlug };
}

export function isValidSlug(rawSlug: string): boolean {
  return validateSlug(rawSlug).valid;
}

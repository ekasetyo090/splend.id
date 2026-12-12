function hasControlOrBackslash(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || value[i] === "\\") {
      return true;
    }
  }
  return false;
}

/**
 * Validates that a redirect target is a safe relative path (e.g. "/dashboard..."),
 * rejecting protocol-relative ("//evil.com"), external URLs, and control characters.
 */
export function safeRedirectPath(
  rawPath: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (typeof rawPath !== "string") {
    return fallback;
  }

  const trimmed = rawPath.trim();
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    hasControlOrBackslash(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://dearcupid.my.id");
    if (
      parsed.origin !== "https://dearcupid.my.id" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

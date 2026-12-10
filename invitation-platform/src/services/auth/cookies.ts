export const SESSION_COOKIE_NAME = "inv_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export const GOOGLE_OAUTH_COOKIE_NAME = "inv_google_oauth";
export const GOOGLE_OAUTH_COOKIE_TTL_SECONDS = 10 * 60; // 10 minutes

export interface GoogleOAuthStatePayload {
  state: string;
  codeVerifier: string;
  redirectTo: string;
}

export function buildSessionCookie(
  token: string,
  maxAgeSeconds = SESSION_TTL_SECONDS,
): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function buildClearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function buildGoogleOAuthStateCookie(
  payload: GoogleOAuthStatePayload,
  maxAgeSeconds = GOOGLE_OAUTH_COOKIE_TTL_SECONDS,
): string {
  const encoded = encodeURIComponent(JSON.stringify(payload));
  return `${GOOGLE_OAUTH_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function buildClearGoogleOAuthStateCookie(): string {
  return `${GOOGLE_OAUTH_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function parseGoogleOAuthStateCookie(
  cookieHeader: string | null | undefined,
): GoogleOAuthStatePayload | null {
  const raw = parseCookieHeader(cookieHeader, GOOGLE_OAUTH_COOKIE_NAME);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<GoogleOAuthStatePayload>;
    if (
      typeof parsed.state !== "string" ||
      !parsed.state ||
      typeof parsed.codeVerifier !== "string" ||
      !parsed.codeVerifier ||
      typeof parsed.redirectTo !== "string" ||
      !parsed.redirectTo
    ) {
      return null;
    }
    return {
      state: parsed.state,
      codeVerifier: parsed.codeVerifier,
      redirectTo: parsed.redirectTo,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(
  cookieHeader: string | null | undefined,
  cookieName: string,
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }
    const name = pair.slice(0, eqIndex).trim();
    if (name === cookieName) {
      const rawValue = pair.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }

  return null;
}

import type { Database } from "@/db/client";
import { parseCookieHeader, SESSION_COOKIE_NAME } from "@/services/auth/cookies";
import { getSessionUser, type AuthUser } from "@/services/auth/service";
import { jsonError } from "@/services/http/response";

/**
 * Resolves the active session user from Astro locals or falls back to the session cookie
 * so route handlers also work when invoked directly in tests without middleware.
 */
export async function resolveAuthenticatedUser(
  request: Request,
  locals: Partial<App.Locals>,
  db: Database,
): Promise<AuthUser | null> {
  if (locals.user) {
    return locals.user;
  }

  const sessionToken = parseCookieHeader(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME,
  );
  if (!sessionToken) {
    return null;
  }

  return getSessionUser({ db, sessionToken });
}

export function unauthorizedResponse(): Response {
  return jsonError("UNAUTHORIZED", "Autentikasi diperlukan.", 401);
}

export function forbiddenResponse(
  message = "Akses ditolak. Hanya administrator yang dapat mengakses endpoint ini.",
): Response {
  return jsonError("FORBIDDEN", message, 403);
}

export type AdminResolutionResult =
  | { ok: true; user: AuthUser }
  | { ok: false; response: Response };

/**
 * Resolves the authenticated user and verifies `role === "admin"`, returning
 * `401` when unauthenticated or `403` when authenticated as a non-admin client.
 */
export async function resolveAdminUser(
  request: Request,
  locals: Partial<App.Locals>,
  db: Database,
): Promise<AdminResolutionResult> {
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return { ok: false, response: unauthorizedResponse() };
  }
  if (user.role !== "admin") {
    return { ok: false, response: forbiddenResponse() };
  }
  return { ok: true, user };
}

import type { APIContext, APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { timingSafeEqualStrings } from "@/core/security/crypto";
import { safeRedirectPath } from "@/core/security/redirect";
import { createDb } from "@/db/client";
import {
  buildClearGoogleOAuthStateCookie,
  buildSessionCookie,
  parseGoogleOAuthStateCookie,
} from "@/services/auth/cookies";
import {
  HttpGoogleOAuthProvider,
  isGoogleOAuthConfigured,
  type GoogleOAuthProvider,
} from "@/services/auth/google.provider";
import { completeGoogleLogin } from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonError } from "@/services/http/response";

function redirectWithClearedOAuthCookie(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      "Set-Cookie": buildClearGoogleOAuthStateCookie(),
    },
  });
}

export interface GoogleCallbackDeps {
  googleProvider?: GoogleOAuthProvider;
}

export async function handleGoogleCallback(
  context: APIContext,
  deps?: GoogleCallbackDeps,
): Promise<Response> {
  const { request, url } = context;

  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return redirectWithClearedOAuthCookie("/login?error=google_access_denied");
  }

  const code = url.searchParams.get("code")?.trim() ?? "";
  const state = url.searchParams.get("state")?.trim() ?? "";
  const oauthCookie = parseGoogleOAuthStateCookie(
    request.headers.get("cookie"),
  );

  if (!code || !state || !oauthCookie) {
    return jsonError(
      "INVALID_OAUTH_STATE",
      "Sesi login Google tidak valid atau sudah kadaluarsa.",
      400,
      {
        "Set-Cookie": buildClearGoogleOAuthStateCookie(),
      },
    );
  }

  const stateMatches = await timingSafeEqualStrings(state, oauthCookie.state);
  if (!stateMatches) {
    return jsonError(
      "OAUTH_STATE_MISMATCH",
      "Validasi keamanan state Google OAuth gagal.",
      400,
      {
        "Set-Cookie": buildClearGoogleOAuthStateCookie(),
      },
    );
  }

  const runtimeEnv = env as AppEnv;
  let googleProvider = deps?.googleProvider;

  if (!googleProvider) {
    if (!isGoogleOAuthConfigured(runtimeEnv)) {
      return redirectWithClearedOAuthCookie(
        "/login?error=google_not_configured",
      );
    }
    const clientId = runtimeEnv.GOOGLE_CLIENT_ID!.trim();
    const clientSecret = runtimeEnv.GOOGLE_CLIENT_SECRET!.trim();
    googleProvider = new HttpGoogleOAuthProvider({ clientId, clientSecret });
  }

  const baseUrl = (runtimeEnv.APP_BASE_URL || url.origin).replace(/\/+$/, "");
  const redirectUri = `${baseUrl}/api/auth/google/callback`;

  let profile;
  try {
    profile = await googleProvider.exchangeCodeForProfile({
      code,
      codeVerifier: oauthCookie.codeVerifier,
      redirectUri,
    });
  } catch {
    return redirectWithClearedOAuthCookie("/login?error=google_oauth_failed");
  }

  const db = createDb(runtimeEnv.DB);
  const result = await completeGoogleLogin({ db, profile });

  if (!result.ok) {
    const errorCodeMap: Record<string, string> = {
      GOOGLE_EMAIL_UNVERIFIED: "google_email_unverified",
      GOOGLE_ACCOUNT_CONFLICT: "google_account_conflict",
    };
    const errorSlug = errorCodeMap[result.code] ?? "google_oauth_failed";
    return redirectWithClearedOAuthCookie(`/login?error=${errorSlug}`);
  }

  const target = safeRedirectPath(oauthCookie.redirectTo, "/dashboard");
  const headers = new Headers({
    Location: target,
  });
  headers.append("Set-Cookie", buildClearGoogleOAuthStateCookie());
  headers.append("Set-Cookie", buildSessionCookie(result.data.sessionToken));

  return new Response(null, {
    status: 302,
    headers,
  });
}

export const GET: APIRoute = (context) => handleGoogleCallback(context);

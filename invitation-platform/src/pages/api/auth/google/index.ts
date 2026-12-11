import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  computeCodeChallengeS256,
  generateCodeVerifier,
  generateSecureToken,
} from "@/core/security/crypto";
import { safeRedirectPath } from "@/core/security/redirect";
import { buildGoogleOAuthStateCookie } from "@/services/auth/cookies";
import {
  buildGoogleAuthorizationUrl,
  isGoogleOAuthConfigured,
} from "@/services/auth/google.provider";
import type { AppEnv } from "@/services/config/env";

export const GET: APIRoute = async ({ url }) => {
  const runtimeEnv = env as AppEnv;

  if (!isGoogleOAuthConfigured(runtimeEnv)) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: "/login?error=google_not_configured",
      },
    });
  }

  const clientId = runtimeEnv.GOOGLE_CLIENT_ID!.trim();

  const redirectTo = safeRedirectPath(
    url.searchParams.get("redirect"),
    "/dashboard",
  );
  const baseUrl = (runtimeEnv.APP_BASE_URL || url.origin).replace(/\/+$/, "");
  const redirectUri = `${baseUrl}/api/auth/google/callback`;

  const state = generateSecureToken(24);
  const codeVerifier = generateCodeVerifier(32);
  const codeChallenge = await computeCodeChallengeS256(codeVerifier);

  const authUrl = buildGoogleAuthorizationUrl({
    clientId,
    redirectUri,
    state,
    codeChallenge,
  });

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl,
      "Set-Cookie": buildGoogleOAuthStateCookie({
        state,
        codeVerifier,
        redirectTo,
      }),
    },
  });
};

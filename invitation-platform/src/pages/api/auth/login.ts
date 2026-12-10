import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { buildSessionCookie } from "@/services/auth/cookies";
import { LoginInputSchema, loginWithPassword } from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk, parseJsonBody } from "@/services/http/response";
import { createTurnstileVerifier } from "@/services/turnstile/verifier";

export const POST: APIRoute = async ({ request }) => {
  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = LoginInputSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data login tidak valid.",
      400,
    );
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const turnstileVerifier = createTurnstileVerifier(runtimeEnv);
  const remoteIp = request.headers.get("CF-Connecting-IP");

  const result = await loginWithPassword({
    db,
    turnstileVerifier,
    email: parsed.data.email,
    password: parsed.data.password,
    turnstileToken: parsed.data.turnstileToken,
    remoteIp,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(
    {
      user: result.data.user,
      expiresAt: result.data.expiresAt,
    },
    200,
    {
      "Set-Cookie": buildSessionCookie(result.data.sessionToken),
    },
  );
};

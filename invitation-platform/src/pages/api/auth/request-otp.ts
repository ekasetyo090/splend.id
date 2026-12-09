import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { requestOtp, RequestOtpInputSchema } from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { createEmailProvider } from "@/services/email/factory";
import { jsonError, jsonOk } from "@/services/http/response";
import { createTurnstileVerifier } from "@/services/turnstile/verifier";

export const POST: APIRoute = async ({ request }) => {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "Format body JSON tidak valid.", 400);
  }

  const parsed = RequestOtpInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data permintaan OTP tidak valid.",
      400,
    );
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const emailProvider = createEmailProvider(runtimeEnv);
  const turnstileVerifier = createTurnstileVerifier(runtimeEnv);
  const remoteIp = request.headers.get("CF-Connecting-IP");

  const result = await requestOtp({
    db,
    emailProvider,
    turnstileVerifier,
    email: parsed.data.email,
    turnstileToken: parsed.data.turnstileToken,
    remoteIp,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

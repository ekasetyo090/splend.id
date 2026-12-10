import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  ForgotPasswordInputSchema,
  requestPasswordReset,
} from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { createEmailProvider } from "@/services/email/factory";
import { jsonError, jsonOk, parseJsonBody } from "@/services/http/response";
import { createTurnstileVerifier } from "@/services/turnstile/verifier";

export const POST: APIRoute = async ({ request, url }) => {
  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = ForgotPasswordInputSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data permintaan reset password tidak valid.",
      400,
    );
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const emailProvider = createEmailProvider(runtimeEnv);
  const turnstileVerifier = createTurnstileVerifier(runtimeEnv);
  const remoteIp = request.headers.get("CF-Connecting-IP");
  const appBaseUrl = (runtimeEnv.APP_BASE_URL || url.origin).replace(/\/+$/, "");

  const result = await requestPasswordReset({
    db,
    emailProvider,
    turnstileVerifier,
    appBaseUrl,
    email: parsed.data.email,
    turnstileToken: parsed.data.turnstileToken,
    remoteIp,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

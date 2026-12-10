import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  RegisterInputSchema,
  registerWithPassword,
} from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { createEmailProvider } from "@/services/email/factory";
import { jsonError, jsonOk, parseJsonBody } from "@/services/http/response";
import { createTurnstileVerifier } from "@/services/turnstile/verifier";

export const POST: APIRoute = async ({ request }) => {
  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = RegisterInputSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data pendaftaran tidak valid.",
      400,
    );
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const emailProvider = createEmailProvider(runtimeEnv);
  const turnstileVerifier = createTurnstileVerifier(runtimeEnv);
  const remoteIp = request.headers.get("CF-Connecting-IP");

  const result = await registerWithPassword({
    db,
    emailProvider,
    turnstileVerifier,
    name: parsed.data.name,
    email: parsed.data.email,
    password: parsed.data.password,
    turnstileToken: parsed.data.turnstileToken,
    remoteIp,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 200);
};

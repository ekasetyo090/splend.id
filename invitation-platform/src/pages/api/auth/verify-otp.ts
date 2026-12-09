import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { buildSessionCookie } from "@/services/auth/cookies";
import { verifyOtp, VerifyOtpInputSchema } from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";

export const POST: APIRoute = async ({ request }) => {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "Format body JSON tidak valid.", 400);
  }

  const parsed = VerifyOtpInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Format verifikasi OTP tidak valid.",
      400,
    );
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);

  const result = await verifyOtp({
    db,
    email: parsed.data.email,
    code: parsed.data.code,
    name: parsed.data.name,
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

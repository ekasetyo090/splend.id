import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { buildSessionCookie } from "@/services/auth/cookies";
import {
  VerifyRegistrationSchema,
  verifyRegistrationOtp,
} from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk, parseJsonBody } from "@/services/http/response";

export const POST: APIRoute = async ({ request }) => {
  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = VerifyRegistrationSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data verifikasi OTP tidak valid.",
      400,
    );
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);

  const result = await verifyRegistrationOtp({
    db,
    email: parsed.data.email,
    code: parsed.data.code,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(
    {
      user: result.data.user,
      expiresAt: result.data.expiresAt,
    },
    201,
    {
      "Set-Cookie": buildSessionCookie(result.data.sessionToken),
    },
  );
};

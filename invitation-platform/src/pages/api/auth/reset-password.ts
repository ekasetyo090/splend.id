import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  ResetPasswordInputSchema,
  resetPasswordWithToken,
} from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk, parseJsonBody } from "@/services/http/response";

export const POST: APIRoute = async ({ request }) => {
  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = ResetPasswordInputSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data reset password tidak valid.",
      400,
    );
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);

  const result = await resetPasswordWithToken({
    db,
    token: parsed.data.token,
    newPassword: parsed.data.newPassword,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import {
  redeemCreditsForInvitation,
  RedeemCreditsInputSchema,
} from "@/services/credits/credits.service";
import { jsonError, jsonOk } from "@/services/http/response";

export const POST: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "Format body JSON tidak valid.", 400);
  }

  const normalized =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? {
          invitationId:
            (rawBody as Record<string, unknown>).invitationId ??
            (rawBody as Record<string, unknown>).invitation_id,
          planId:
            (rawBody as Record<string, unknown>).planId ??
            (rawBody as Record<string, unknown>).plan_id,
        }
      : rawBody;

  const parsed = RedeemCreditsInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data penukaran kredit tidak valid.",
      400,
    );
  }

  const result = await redeemCreditsForInvitation({
    db,
    rawDb: runtimeEnv.DB,
    user,
    input: parsed.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 200);
};

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { PartnerBrandingInputSchema } from "@/core/schemas/partner";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { updateSelfPartnerBranding } from "@/services/credits/credits.service";
import { jsonError, jsonOk } from "@/services/http/response";

export const PATCH: APIRoute = async ({ request, locals }) => {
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
          partnerName:
            (rawBody as Record<string, unknown>).partnerName !== undefined
              ? (rawBody as Record<string, unknown>).partnerName
              : (rawBody as Record<string, unknown>).partner_name,
          partnerUrl:
            (rawBody as Record<string, unknown>).partnerUrl !== undefined
              ? (rawBody as Record<string, unknown>).partnerUrl
              : (rawBody as Record<string, unknown>).partner_url,
        }
      : rawBody;

  const parsed = PartnerBrandingInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data co-branding tidak valid.",
      400,
    );
  }

  const result = await updateSelfPartnerBranding({
    db,
    user,
    input: parsed.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  updateAdminUserPartner,
  UpdateAdminUserPartnerInputSchema,
} from "@/services/admin/admin.service";
import { resolveAdminUser } from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";

export const PATCH: APIRoute = async ({ request, locals, params }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const auth = await resolveAdminUser(request, locals, db);
  if (!auth.ok) {
    return auth.response;
  }

  const userId = params.id?.trim() ?? "";
  if (!userId) {
    return jsonError("INVALID_ID", "ID pengguna tidak valid.", 400);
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
          canSelfCobrand:
            (rawBody as Record<string, unknown>).canSelfCobrand !== undefined
              ? (rawBody as Record<string, unknown>).canSelfCobrand
              : (rawBody as Record<string, unknown>).can_self_cobrand,
        }
      : rawBody;

  const parsed = UpdateAdminUserPartnerInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data mitra co-branding tidak valid.",
      400,
    );
  }

  const result = await updateAdminUserPartner({
    db,
    admin: auth.user,
    userId,
    input: parsed.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

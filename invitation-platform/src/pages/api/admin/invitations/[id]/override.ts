import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  overrideAdminInvitation,
  AdminOverrideInvitationInputSchema,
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

  const invitationId = params.id?.trim() ?? "";
  if (!invitationId) {
    return jsonError("INVALID_ID", "ID undangan tidak valid.", 400);
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "Format body JSON tidak valid.", 400);
  }

  let normalized: unknown = rawBody;
  if (rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)) {
    const obj = rawBody as Record<string, unknown>;
    normalized = {
      slug: obj.slug,
      status: obj.status,
      expiresAt: obj.expiresAt !== undefined ? obj.expiresAt : obj.expires_at,
      extendMonths:
        obj.extendMonths !== undefined ? obj.extendMonths : obj.extend_months,
    };
  }

  const parsed = AdminOverrideInvitationInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data override undangan tidak valid.",
      400,
    );
  }

  const result = await overrideAdminInvitation({
    db,
    admin: auth.user,
    invitationId,
    input: parsed.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

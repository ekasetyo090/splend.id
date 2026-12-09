import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  updateAdminTemplate,
  UpdateAdminTemplateInputSchema,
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

  const templateId = params.id?.trim() ?? "";
  if (!templateId) {
    return jsonError("INVALID_ID", "ID template tidak valid.", 400);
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
          isActive:
            (rawBody as Record<string, unknown>).isActive ??
            (rawBody as Record<string, unknown>).is_active,
          sortOrder:
            (rawBody as Record<string, unknown>).sortOrder ??
            (rawBody as Record<string, unknown>).sort_order,
        }
      : rawBody;

  const parsed = UpdateAdminTemplateInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data template tidak valid.",
      400,
    );
  }

  const result = await updateAdminTemplate({
    db,
    admin: auth.user,
    templateId,
    input: parsed.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

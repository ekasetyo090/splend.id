import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  deleteAdminPlan,
  updateAdminPlan,
  UpdateAdminPlanInputSchema,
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

  const planId = params.id?.trim() ?? "";
  if (!planId) {
    return jsonError("INVALID_ID", "ID paket tidak valid.", 400);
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
          name: (rawBody as Record<string, unknown>).name,
          priceIdr:
            (rawBody as Record<string, unknown>).priceIdr ??
            (rawBody as Record<string, unknown>).price_idr,
          originalPriceIdr:
            (rawBody as Record<string, unknown>).originalPriceIdr !== undefined
              ? (rawBody as Record<string, unknown>).originalPriceIdr
              : (rawBody as Record<string, unknown>).original_price_idr,
          promoLabel:
            (rawBody as Record<string, unknown>).promoLabel !== undefined
              ? (rawBody as Record<string, unknown>).promoLabel
              : (rawBody as Record<string, unknown>).promo_label,
          durationMonths:
            (rawBody as Record<string, unknown>).durationMonths ??
            (rawBody as Record<string, unknown>).duration_months,
          maxPhotos:
            (rawBody as Record<string, unknown>).maxPhotos ??
            (rawBody as Record<string, unknown>).max_photos,
          allowCustomMusic:
            (rawBody as Record<string, unknown>).allowCustomMusic ??
            (rawBody as Record<string, unknown>).allow_custom_music,
          creditCost:
            (rawBody as Record<string, unknown>).creditCost !== undefined
              ? (rawBody as Record<string, unknown>).creditCost
              : (rawBody as Record<string, unknown>).credit_cost,
          isActive:
            (rawBody as Record<string, unknown>).isActive ??
            (rawBody as Record<string, unknown>).is_active,
        }
      : rawBody;

  const parsed = UpdateAdminPlanInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data paket tidak valid.",
      400,
    );
  }

  const result = await updateAdminPlan({
    db,
    admin: auth.user,
    planId,
    input: parsed.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

export const DELETE: APIRoute = async ({ request, locals, params }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const auth = await resolveAdminUser(request, locals, db);
  if (!auth.ok) {
    return auth.response;
  }

  const planId = params.id?.trim() ?? "";
  if (!planId) {
    return jsonError("INVALID_ID", "ID paket tidak valid.", 400);
  }

  const result = await deleteAdminPlan({
    db,
    admin: auth.user,
    planId,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

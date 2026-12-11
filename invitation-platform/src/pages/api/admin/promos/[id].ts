import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  deleteAdminPromo,
  updateAdminPromo,
  UpdateAdminPromoInputSchema,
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

  const promoId = params.id?.trim() ?? "";
  if (!promoId) {
    return jsonError("INVALID_ID", "ID voucher tidak valid.", 400);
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
          code: (rawBody as Record<string, unknown>).code,
          description: (rawBody as Record<string, unknown>).description,
          discountType:
            (rawBody as Record<string, unknown>).discountType ??
            (rawBody as Record<string, unknown>).discount_type,
          discountValue:
            (rawBody as Record<string, unknown>).discountValue ??
            (rawBody as Record<string, unknown>).discount_value,
          maxDiscountIdr:
            (rawBody as Record<string, unknown>).maxDiscountIdr !== undefined
              ? (rawBody as Record<string, unknown>).maxDiscountIdr
              : (rawBody as Record<string, unknown>).max_discount_idr,
          minOrderIdr:
            (rawBody as Record<string, unknown>).minOrderIdr ??
            (rawBody as Record<string, unknown>).min_order_idr,
          maxUses:
            (rawBody as Record<string, unknown>).maxUses !== undefined
              ? (rawBody as Record<string, unknown>).maxUses
              : (rawBody as Record<string, unknown>).max_uses,
          startsAt:
            (rawBody as Record<string, unknown>).startsAt !== undefined
              ? (rawBody as Record<string, unknown>).startsAt
              : (rawBody as Record<string, unknown>).starts_at,
          expiresAt:
            (rawBody as Record<string, unknown>).expiresAt !== undefined
              ? (rawBody as Record<string, unknown>).expiresAt
              : (rawBody as Record<string, unknown>).expires_at,
          isActive:
            (rawBody as Record<string, unknown>).isActive ??
            (rawBody as Record<string, unknown>).is_active,
        }
      : rawBody;

  const parsed = UpdateAdminPromoInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data pembaruan voucher tidak valid.",
      400,
    );
  }

  const result = await updateAdminPromo({
    db,
    admin: auth.user,
    promoId,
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

  const promoId = params.id?.trim() ?? "";
  if (!promoId) {
    return jsonError("INVALID_ID", "ID voucher tidak valid.", 400);
  }

  const result = await deleteAdminPromo({
    db,
    admin: auth.user,
    promoId,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

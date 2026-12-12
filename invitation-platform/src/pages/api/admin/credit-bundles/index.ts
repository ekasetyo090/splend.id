import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  createAdminCreditBundle,
  CreateAdminCreditBundleInputSchema,
  listAdminCreditBundles,
} from "@/services/admin/admin.service";
import { resolveAdminUser } from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";

export const GET: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const auth = await resolveAdminUser(request, locals, db);
  if (!auth.ok) {
    return auth.response;
  }

  const bundles = await listAdminCreditBundles(db);
  return jsonOk({ bundles });
};

export const POST: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const auth = await resolveAdminUser(request, locals, db);
  if (!auth.ok) {
    return auth.response;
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
          id: (rawBody as Record<string, unknown>).id,
          name: (rawBody as Record<string, unknown>).name,
          description: (rawBody as Record<string, unknown>).description,
          credits: (rawBody as Record<string, unknown>).credits,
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
          isActive:
            (rawBody as Record<string, unknown>).isActive ??
            (rawBody as Record<string, unknown>).is_active,
        }
      : rawBody;

  const parsed = CreateAdminCreditBundleInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data bundle kredit tidak valid.",
      400,
    );
  }

  const result = await createAdminCreditBundle({
    db,
    admin: auth.user,
    input: parsed.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 201);
};

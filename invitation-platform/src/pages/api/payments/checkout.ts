import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";
import {
  createFallbackPaymentAdapter,
  createPaymentAdapter,
} from "@/services/payment/factory";
import {
  CheckoutInputSchema,
  createCheckoutOrder,
} from "@/services/payment/payment.service";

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
          method:
            (rawBody as Record<string, unknown>).method ??
            (rawBody as Record<string, unknown>).paymentMethod ??
            (rawBody as Record<string, unknown>).payment_method,
          promoCode:
            (rawBody as Record<string, unknown>).promoCode !== undefined
              ? (rawBody as Record<string, unknown>).promoCode
              : (rawBody as Record<string, unknown>).promo_code,
        }
      : rawBody;

  const parsed = CheckoutInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data checkout tidak valid.",
      400,
    );
  }

  const baseUrl = runtimeEnv.APP_BASE_URL || new URL(request.url).origin;
  const paymentAdapter = createPaymentAdapter(runtimeEnv);
  const fallbackAdapter = createFallbackPaymentAdapter(
    runtimeEnv,
    paymentAdapter.providerName,
  );

  const result = await createCheckoutOrder({
    db,
    paymentAdapter,
    fallbackAdapter,
    user,
    input: parsed.data,
    baseUrl,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 201);
};

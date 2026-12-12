import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import {
  CheckoutCreditBundleInputSchema,
  createCreditBundleCheckout,
} from "@/services/credits/credits.service";
import { jsonError, jsonOk } from "@/services/http/response";
import {
  createFallbackPaymentAdapter,
  createPaymentAdapter,
} from "@/services/payment/factory";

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
          bundleId:
            (rawBody as Record<string, unknown>).bundleId ??
            (rawBody as Record<string, unknown>).bundle_id,
          method:
            (rawBody as Record<string, unknown>).method ??
            (rawBody as Record<string, unknown>).paymentMethod ??
            (rawBody as Record<string, unknown>).payment_method,
        }
      : rawBody;

  const parsed = CheckoutCreditBundleInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data checkout bundling kredit tidak valid.",
      400,
    );
  }

  const baseUrl = runtimeEnv.APP_BASE_URL || new URL(request.url).origin;
  const paymentAdapter = createPaymentAdapter(runtimeEnv);
  const fallbackAdapter = createFallbackPaymentAdapter(
    runtimeEnv,
    paymentAdapter.providerName,
  );

  const result = await createCreditBundleCheckout({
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

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import type { AppEnv } from "@/services/config/env";
import { createEmailProvider } from "@/services/email/factory";
import { jsonError, jsonOk } from "@/services/http/response";
import { createPaymentAdapter } from "@/services/payment/factory";
import { processPaymentWebhook } from "@/services/payment/payment.service";

export const POST: APIRoute = async ({ request }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const effectiveProvider =
    (runtimeEnv.PAYMENT_PROVIDER ?? "mock").trim().toLowerCase() === "mock"
      ? "mock"
      : "tripay";
  const paymentAdapter = createPaymentAdapter(runtimeEnv, effectiveProvider);
  const emailProvider = createEmailProvider(runtimeEnv);
  const baseUrl = runtimeEnv.APP_BASE_URL || new URL(request.url).origin;

  const rawBody = await request.text();

  const result = await processPaymentWebhook({
    db,
    rawDb: runtimeEnv.DB,
    paymentAdapter,
    emailProvider,
    rawBody,
    headers: request.headers,
    baseUrl,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 200);
};

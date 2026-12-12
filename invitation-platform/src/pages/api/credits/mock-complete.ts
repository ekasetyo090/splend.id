import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { getOwnedCreditOrderByCode } from "@/services/credits/credits.service";
import { createEmailProvider } from "@/services/email/factory";
import { jsonError, jsonOk } from "@/services/http/response";
import { createPaymentAdapter } from "@/services/payment/factory";
import { MOCK_VALID_WEBHOOK_SIGNATURE } from "@/services/payment/mock.adapter";
import { processPaymentWebhook } from "@/services/payment/payment.service";

const MockCompleteCreditInputSchema = z.object({
  orderCode: z.string().min(1),
  status: z.enum(["PAID", "EXPIRED", "FAILED"]).default("PAID"),
});

export const POST: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = env as AppEnv;
  if ((runtimeEnv.PAYMENT_PROVIDER ?? "mock") !== "mock") {
    return jsonError(
      "MOCK_DISABLED",
      "Simulasi pembayaran hanya tersedia saat PAYMENT_PROVIDER=mock.",
      403,
    );
  }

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

  const parsed = MockCompleteCreditInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError("VALIDATION_ERROR", "Data simulasi tidak valid.", 400);
  }

  const ownedOrder = await getOwnedCreditOrderByCode({
    db,
    orderCode: parsed.data.orderCode,
    user,
  });
  if (!ownedOrder.ok) {
    return jsonError(ownedOrder.code, ownedOrder.message, ownedOrder.status);
  }

  const order = ownedOrder.data.order;
  const mockWebhookBody = JSON.stringify({
    reference: order.gatewayRef ?? `MOCK-${order.orderCode}`,
    merchant_ref: order.orderCode,
    payment_method_code: order.paymentMethod,
    total_amount: order.amountIdr,
    status: parsed.data.status,
    paid_at:
      parsed.data.status === "PAID" ? Math.floor(Date.now() / 1000) : null,
  });

  const headers = new Headers({
    "X-Callback-Event": "payment_status",
    "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
  });

  const paymentAdapter = createPaymentAdapter(runtimeEnv, "mock");
  const emailProvider = createEmailProvider(runtimeEnv);
  const baseUrl = runtimeEnv.APP_BASE_URL || new URL(request.url).origin;

  const result = await processPaymentWebhook({
    db,
    rawDb: runtimeEnv.DB,
    paymentAdapter,
    emailProvider,
    rawBody: mockWebhookBody,
    headers,
    baseUrl,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 200);
};

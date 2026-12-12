import type { AppEnv } from "@/services/config/env";
import { FintarAdapter } from "./fintar.adapter";
import { MockPaymentAdapter } from "./mock.adapter";
import { TripayAdapter } from "./tripay.adapter";
import type { PaymentGatewayAdapter } from "./types";

export function createPaymentAdapter(
  env: AppEnv,
  overrideProvider?: string,
): PaymentGatewayAdapter {
  const provider = (overrideProvider ?? env.PAYMENT_PROVIDER ?? "mock")
    .trim()
    .toLowerCase();

  if (provider === "mock") {
    return new MockPaymentAdapter({
      appBaseUrl: env.APP_BASE_URL,
    });
  }

  if (provider === "fintar") {
    return new FintarAdapter({
      apiKey: env.FINTAR_API_KEY ?? "",
      webhookSecret: env.FINTAR_WEBHOOK_SECRET ?? "",
      baseUrl: env.FINTAR_BASE_URL,
    });
  }

  if (provider === "tripay") {
    return new TripayAdapter({
      env: env.TRIPAY_ENV === "production" ? "production" : "sandbox",
      apiKey: env.TRIPAY_API_KEY ?? "",
      privateKey: env.TRIPAY_PRIVATE_KEY ?? "",
      merchantCode: env.TRIPAY_MERCHANT_CODE ?? "",
    });
  }

  throw new Error(`PAYMENT_PROVIDER tidak dikenal: ${provider}`);
}

export function createPaymentGatewayAdapter(
  env: AppEnv,
  overrideProvider?: string,
): PaymentGatewayAdapter {
  return createPaymentAdapter(env, overrideProvider);
}

export function createFallbackPaymentAdapter(
  env: AppEnv,
  primaryProvider: string,
): PaymentGatewayAdapter | null {
  const fallback = env.PAYMENT_FALLBACK_PROVIDER?.trim().toLowerCase() ?? "";
  if (!fallback || fallback === primaryProvider.trim().toLowerCase()) {
    return null;
  }

  return createPaymentAdapter(env, fallback);
}

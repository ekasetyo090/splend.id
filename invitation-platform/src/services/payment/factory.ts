import type { AppEnv } from "@/services/config/env";
import { MockPaymentAdapter } from "./mock.adapter";
import { TripayAdapter } from "./tripay.adapter";
import type { PaymentGatewayAdapter } from "./types";

export function createPaymentGatewayAdapter(
  env: AppEnv,
): PaymentGatewayAdapter {
  const provider = env.PAYMENT_PROVIDER ?? "mock";

  if (provider === "mock") {
    return new MockPaymentAdapter({
      appBaseUrl: env.APP_BASE_URL,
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

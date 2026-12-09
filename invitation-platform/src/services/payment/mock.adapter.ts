import { timingSafeEqualStrings } from "@/core/security/crypto";
import { parseTripayWebhookPayload } from "./tripay.adapter";
import type {
  CreateInvoiceInput,
  CreateInvoiceResult,
  ParsedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const MOCK_VALID_WEBHOOK_SIGNATURE = "mock-valid-signature";

export interface MockPaymentAdapterConfig {
  appBaseUrl?: string;
}

export class MockPaymentAdapter implements PaymentGatewayAdapter {
  readonly providerName = "mock" as const;
  private readonly appBaseUrl: string;

  constructor(config: MockPaymentAdapterConfig = {}) {
    const rawBase = config.appBaseUrl?.trim() || "http://localhost:4321";
    this.appBaseUrl = rawBase.replace(/\/+$/, "");
  }

  async createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult> {
    const gatewayRef = `MOCK-${input.orderCode}`;
    const checkoutUrl = `${this.appBaseUrl}/dashboard/orders/${encodeURIComponent(input.orderCode)}`;
    const isQris = input.method.toUpperCase() === "QRIS";

    return {
      gatewayRef,
      checkoutUrl,
      qrUrl: isQris
        ? `${this.appBaseUrl}/api/payments/orders/${encodeURIComponent(input.orderCode)}?qr=mock`
        : undefined,
      payCode: isQris ? undefined : `8808${input.orderCode.replace(/[^0-9]/g, "").slice(-8).padStart(8, "0")}`,
      feeCustomerIdr: 0,
      expiredAt: new Date(input.expiredTimeUnix * 1000).toISOString(),
    };
  }

  async verifyWebhookSignature(
    _rawBody: string,
    headers: Headers,
  ): Promise<boolean> {
    const callbackEvent = headers.get("X-Callback-Event");
    if (callbackEvent !== "payment_status") {
      return false;
    }

    const providedSignature = headers.get("X-Callback-Signature");
    if (!providedSignature) {
      return false;
    }

    return timingSafeEqualStrings(
      MOCK_VALID_WEBHOOK_SIGNATURE,
      providedSignature.trim(),
    );
  }

  parseWebhook(rawBody: string): ParsedWebhookEvent {
    return parseTripayWebhookPayload(rawBody);
  }
}

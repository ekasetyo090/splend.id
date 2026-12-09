import { hmacSha256Hex, timingSafeEqualStrings } from "@/core/security/crypto";
import type {
  CreateInvoiceInput,
  CreateInvoiceResult,
  ParsedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export interface TripayAdapterConfig {
  env: "sandbox" | "production";
  apiKey: string;
  privateKey: string;
  merchantCode: string;
  fetchFn?: typeof fetch;
}

interface TripayCreateTransactionResponse {
  success?: boolean;
  message?: string;
  data?: {
    reference?: string;
    merchant_ref?: string;
    checkout_url?: string;
    qr_url?: string | null;
    pay_code?: string | null;
    fee_customer?: number | null;
    expired_time?: number | null;
  };
}

interface TripayWebhookPayload {
  reference?: unknown;
  merchant_ref?: unknown;
  payment_method?: unknown;
  payment_method_code?: unknown;
  total_amount?: unknown;
  amount_received?: unknown;
  status?: unknown;
  paid_at?: unknown;
}

const TRIPAY_BASE_URLS: Record<"sandbox" | "production", string> = {
  sandbox: "https://tripay.co.id/api-sandbox",
  production: "https://tripay.co.id/api",
};

export function mapTripayStatus(
  rawStatus: unknown,
): ParsedWebhookEvent["status"] {
  if (typeof rawStatus !== "string") {
    throw new Error("Status webhook Tripay tidak valid.");
  }

  const normalized = rawStatus.trim().toUpperCase();
  if (normalized === "PAID") {
    return "paid";
  }
  if (normalized === "EXPIRED") {
    return "expired";
  }
  if (normalized === "FAILED") {
    return "failed";
  }

  throw new Error(`Status webhook Tripay tidak dikenali: ${rawStatus}`);
}

export function parseTripayWebhookPayload(rawBody: string): ParsedWebhookEvent {
  let payload: TripayWebhookPayload;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Payload webhook harus berupa JSON object.");
    }
    payload = parsed as TripayWebhookPayload;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Payload webhook")) {
      throw err;
    }
    throw new Error("Format JSON webhook Tripay tidak valid.");
  }

  const orderCode =
    typeof payload.merchant_ref === "string" ? payload.merchant_ref.trim() : "";
  const gatewayRef =
    typeof payload.reference === "string" ? payload.reference.trim() : "";

  if (!orderCode) {
    throw new Error("Field merchant_ref wajib ada pada webhook Tripay.");
  }
  if (!gatewayRef) {
    throw new Error("Field reference wajib ada pada webhook Tripay.");
  }

  const status = mapTripayStatus(payload.status);

  let amountPaidIdr = 0;
  if (
    typeof payload.total_amount === "number" &&
    Number.isFinite(payload.total_amount)
  ) {
    amountPaidIdr = Math.round(payload.total_amount);
  } else if (
    typeof payload.amount_received === "number" &&
    Number.isFinite(payload.amount_received)
  ) {
    amountPaidIdr = Math.round(payload.amount_received);
  }

  const paymentMethod =
    typeof payload.payment_method_code === "string" &&
    payload.payment_method_code.trim()
      ? payload.payment_method_code.trim()
      : typeof payload.payment_method === "string" &&
          payload.payment_method.trim()
        ? payload.payment_method.trim()
        : "UNKNOWN";

  let paidAt: string | null = null;
  if (typeof payload.paid_at === "number" && payload.paid_at > 0) {
    paidAt = new Date(payload.paid_at * 1000).toISOString();
  } else if (typeof payload.paid_at === "string" && payload.paid_at.trim()) {
    const d = new Date(payload.paid_at);
    if (!Number.isNaN(d.getTime())) {
      paidAt = d.toISOString();
    }
  }

  return {
    orderCode,
    gatewayRef,
    status,
    amountPaidIdr,
    paymentMethod,
    paidAt,
    rawPayload: rawBody,
  };
}

export class TripayAdapter implements PaymentGatewayAdapter {
  readonly providerName = "tripay" as const;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly privateKey: string;
  private readonly merchantCode: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: TripayAdapterConfig) {
    if (!config.apiKey.trim()) {
      throw new Error("TRIPAY_API_KEY wajib dikonfigurasi untuk TripayAdapter.");
    }
    if (!config.privateKey.trim()) {
      throw new Error(
        "TRIPAY_PRIVATE_KEY wajib dikonfigurasi untuk TripayAdapter.",
      );
    }
    if (!config.merchantCode.trim()) {
      throw new Error(
        "TRIPAY_MERCHANT_CODE wajib dikonfigurasi untuk TripayAdapter.",
      );
    }

    this.baseUrl = TRIPAY_BASE_URLS[config.env];
    this.apiKey = config.apiKey.trim();
    this.privateKey = config.privateKey.trim();
    this.merchantCode = config.merchantCode.trim();
    this.fetchFn = config.fetchFn ?? fetch;
  }

  async generateCreateSignature(
    orderCode: string,
    amountIdr: number,
  ): Promise<string> {
    const payload = `${this.merchantCode}${orderCode}${amountIdr}`;
    return hmacSha256Hex(this.privateKey, payload);
  }

  async createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult> {
    const signature = await this.generateCreateSignature(
      input.orderCode,
      input.amountIdr,
    );

    const response = await this.fetchFn(
      `${this.baseUrl}/transaction/create`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          method: input.method,
          merchant_ref: input.orderCode,
          amount: input.amountIdr,
          customer_name: input.customerName,
          customer_email: input.customerEmail,
          order_items: [
            {
              sku: input.orderCode,
              name: input.itemName,
              price: input.amountIdr,
              quantity: 1,
            },
          ],
          callback_url: input.callbackUrl,
          return_url: input.returnUrl,
          expired_time: input.expiredTimeUnix,
          signature,
        }),
      },
    );

    const bodyText = await response.text();
    let parsed: TripayCreateTransactionResponse;
    try {
      parsed = JSON.parse(bodyText) as TripayCreateTransactionResponse;
    } catch {
      throw new Error(
        `Tripay API mengembalikan respons non-JSON (${response.status}).`,
      );
    }

    if (!response.ok || !parsed.success || !parsed.data) {
      throw new Error(
        `Tripay API error (${response.status}): ${parsed.message ?? "Gagal membuat transaksi."}`,
      );
    }

    const data = parsed.data;
    if (!data.reference || !data.checkout_url) {
      throw new Error(
        "Tripay API tidak mengembalikan reference atau checkout_url.",
      );
    }

    const expiredUnix =
      typeof data.expired_time === "number" && data.expired_time > 0
        ? data.expired_time
        : input.expiredTimeUnix;

    return {
      gatewayRef: data.reference,
      checkoutUrl: data.checkout_url,
      qrUrl: data.qr_url ?? undefined,
      payCode: data.pay_code ?? undefined,
      feeCustomerIdr:
        typeof data.fee_customer === "number" ? data.fee_customer : 0,
      expiredAt: new Date(expiredUnix * 1000).toISOString(),
    };
  }

  async verifyWebhookSignature(
    rawBody: string,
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

    const normalizedProvided = providedSignature.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(normalizedProvided)) {
      return false;
    }

    const expectedSignature = await hmacSha256Hex(this.privateKey, rawBody);
    return timingSafeEqualStrings(expectedSignature, normalizedProvided);
  }

  parseWebhook(rawBody: string): ParsedWebhookEvent {
    return parseTripayWebhookPayload(rawBody);
  }
}

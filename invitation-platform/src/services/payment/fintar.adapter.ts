import { hmacSha256Hex, timingSafeEqualStrings } from "@/core/security/crypto";
import type {
  CreateInvoiceInput,
  CreateInvoiceResult,
  ParsedWebhookEvent,
  PaymentGatewayAdapter,
} from "./types";

export const DEFAULT_FINTAR_BASE_URL = "https://api.fintar.id";
export const FINTAR_WEBHOOK_TOLERANCE_SECONDS = 300;

export interface FintarAdapterConfig {
  apiKey: string;
  webhookSecret: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
  nowSecondsFn?: () => number;
}

interface FintarTransactionData {
  id?: unknown;
  payment_request_id?: unknown;
  external_id?: unknown;
  merchant_ref?: unknown;
  checkout_url?: unknown;
  qr_url?: unknown;
  pay_code?: unknown;
  fee_customer?: unknown;
  expired_at?: unknown;
  amount?: unknown;
  total_amount?: unknown;
  paid_amount?: unknown;
  payment_method?: unknown;
  payment_method_code?: unknown;
  channel?: unknown;
  status?: unknown;
  paid_at?: unknown;
}

interface FintarApiEnvelope {
  message?: unknown;
  error?: unknown;
  data?: FintarTransactionData;
  id?: unknown;
  payment_request_id?: unknown;
  checkout_url?: unknown;
  qr_url?: unknown;
  pay_code?: unknown;
  fee_customer?: unknown;
  expired_at?: unknown;
}

interface FintarWebhookEnvelope {
  event?: unknown;
  type?: unknown;
  status?: unknown;
  id?: unknown;
  payment_request_id?: unknown;
  external_id?: unknown;
  merchant_ref?: unknown;
  amount?: unknown;
  total_amount?: unknown;
  paid_amount?: unknown;
  payment_method?: unknown;
  payment_method_code?: unknown;
  channel?: unknown;
  paid_at?: unknown;
  data?: FintarTransactionData;
}

const FINTAR_PAYMENT_METHOD_MAP: Readonly<Record<string, readonly string[]>> = {
  QRIS: ["qris"],
};

export function mapFintarPaymentMethods(method: string): string[] | undefined {
  const normalized = method.trim().toUpperCase();
  const mapped = FINTAR_PAYMENT_METHOD_MAP[normalized];
  return mapped ? [...mapped] : undefined;
}

export function mapFintarStatus(
  rawEventOrStatus: unknown,
): ParsedWebhookEvent["status"] {
  if (typeof rawEventOrStatus !== "string") {
    throw new Error("Status atau event webhook Fintar tidak valid.");
  }

  const normalized = rawEventOrStatus.trim().toLowerCase();
  if (
    normalized === "payment.paid" ||
    normalized === "paid" ||
    normalized === "succeeded"
  ) {
    return "paid";
  }
  if (normalized === "payment.expired" || normalized === "expired") {
    return "expired";
  }
  if (normalized === "payment.failed" || normalized === "failed") {
    return "failed";
  }

  throw new Error(`Status webhook Fintar tidak dikenali: ${rawEventOrStatus}`);
}

export function parseFintarSignatureHeader(
  headerValue: string | null,
): { timestamp: number; signatureHex: string } | null {
  if (!headerValue || !headerValue.trim()) {
    return null;
  }

  let rawTimestamp: string | null = null;
  let rawSignature: string | null = null;

  for (const segment of headerValue.split(",")) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) {
      return null;
    }
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key === "t") {
      if (rawTimestamp !== null) return null;
      rawTimestamp = val;
    } else if (key === "v1") {
      if (rawSignature !== null) return null;
      rawSignature = val;
    }
  }

  if (!rawTimestamp || !rawSignature) {
    return null;
  }
  if (!/^\d+$/.test(rawTimestamp)) {
    return null;
  }
  const timestamp = Number.parseInt(rawTimestamp, 10);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) {
    return null;
  }

  const normalizedSig = rawSignature.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedSig)) {
    return null;
  }

  return {
    timestamp,
    signatureHex: normalizedSig,
  };
}

function parseIsoOrUnixTimestamp(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return new Date(raw * 1000).toISOString();
  }
  if (typeof raw === "string" && raw.trim()) {
    const parsed = new Date(raw.trim());
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return null;
}

function firstNonEmptyString(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }
  return "";
}

export function parseFintarWebhookPayload(rawBody: string): ParsedWebhookEvent {
  let envelope: FintarWebhookEnvelope;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Payload webhook harus berupa JSON object.");
    }
    envelope = parsed as FintarWebhookEnvelope;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Payload webhook")) {
      throw err;
    }
    throw new Error("Format JSON webhook Fintar tidak valid.");
  }

  const data =
    envelope.data && typeof envelope.data === "object" && !Array.isArray(envelope.data)
      ? envelope.data
      : envelope;

  const orderCode = firstNonEmptyString(data.external_id, data.merchant_ref);
  const gatewayRef = firstNonEmptyString(
    data.payment_request_id,
    data.id,
    envelope.id,
  );

  if (!orderCode) {
    throw new Error(
      "Field external_id atau merchant_ref wajib ada pada webhook Fintar.",
    );
  }
  if (!gatewayRef) {
    throw new Error(
      "Field payment_request_id atau id wajib ada pada webhook Fintar.",
    );
  }

  const statusCandidate =
    envelope.event ?? envelope.type ?? data.status ?? envelope.status;
  const status = mapFintarStatus(statusCandidate);

  let amountPaidIdr = 0;
  for (const candidate of [data.amount, data.total_amount, data.paid_amount]) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      amountPaidIdr = Math.round(candidate);
      break;
    }
  }

  let paymentMethod = "UNKNOWN";
  for (const candidate of [
    data.payment_method,
    data.payment_method_code,
    data.channel,
  ]) {
    if (typeof candidate === "string" && candidate.trim()) {
      paymentMethod = candidate.trim().toUpperCase();
      break;
    }
  }

  const paidAt = parseIsoOrUnixTimestamp(data.paid_at);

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

export class FintarAdapter implements PaymentGatewayAdapter {
  readonly providerName = "fintar" as const;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly webhookSecret: string;
  private readonly fetchFn: typeof fetch;
  private readonly nowSecondsFn: () => number;

  constructor(config: FintarAdapterConfig) {
    if (!config.apiKey.trim()) {
      throw new Error("FINTAR_API_KEY wajib dikonfigurasi untuk FintarAdapter.");
    }
    if (!config.webhookSecret.trim()) {
      throw new Error(
        "FINTAR_WEBHOOK_SECRET wajib dikonfigurasi untuk FintarAdapter.",
      );
    }

    const rawBaseUrl = (config.baseUrl?.trim() || DEFAULT_FINTAR_BASE_URL).replace(
      /\/+$/,
      "",
    );
    if (!rawBaseUrl.startsWith("https://") && !rawBaseUrl.startsWith("http://")) {
      throw new Error("FINTAR_BASE_URL harus berupa URL HTTP/HTTPS yang valid.");
    }

    this.baseUrl = rawBaseUrl;
    this.apiKey = config.apiKey.trim();
    this.webhookSecret = config.webhookSecret.trim();
    this.fetchFn = config.fetchFn ?? fetch;
    this.nowSecondsFn =
      config.nowSecondsFn ?? (() => Math.floor(Date.now() / 1000));
  }

  async createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult> {
    const paymentMethods = mapFintarPaymentMethods(input.method);
    const requestPayload: Record<string, unknown> = {
      external_id: input.orderCode,
      order_items: [
        {
          name: input.itemName,
          price: input.amountIdr,
          quantity: 1,
        },
      ],
      customer: {
        name: input.customerName,
        email: input.customerEmail,
      },
      return_url: input.returnUrl,
    };

    if (paymentMethods) {
      requestPayload.payment_methods = paymentMethods;
    }

    const response = await this.fetchFn(`${this.baseUrl}/v1/transactions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Idempotency-Key": input.orderCode,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify(requestPayload),
    });

    const bodyText = await response.text();
    let parsed: FintarApiEnvelope;
    try {
      parsed = JSON.parse(bodyText) as FintarApiEnvelope;
    } catch {
      throw new Error(
        `Fintar API mengembalikan respons non-JSON (${response.status}).`,
      );
    }

    if (!response.ok) {
      const errorMsg =
        typeof parsed.message === "string"
          ? parsed.message
          : typeof parsed.error === "string"
            ? parsed.error
            : "Gagal membuat transaksi.";
      throw new Error(`Fintar API error (${response.status}): ${errorMsg}`);
    }

    const tx =
      parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
        ? parsed.data
        : parsed;

    const gatewayRef = firstNonEmptyString(tx.payment_request_id, tx.id);
    const checkoutUrl =
      typeof tx.checkout_url === "string" ? tx.checkout_url.trim() : "";

    if (!gatewayRef || !checkoutUrl) {
      throw new Error(
        "Fintar API tidak mengembalikan payment_request_id/id atau checkout_url.",
      );
    }

    const expiredAt =
      parseIsoOrUnixTimestamp(tx.expired_at) ??
      new Date(input.expiredTimeUnix * 1000).toISOString();

    return {
      gatewayRef,
      checkoutUrl,
      qrUrl: typeof tx.qr_url === "string" && tx.qr_url ? tx.qr_url : undefined,
      payCode:
        typeof tx.pay_code === "string" && tx.pay_code ? tx.pay_code : undefined,
      feeCustomerIdr:
        typeof tx.fee_customer === "number" && Number.isFinite(tx.fee_customer)
          ? tx.fee_customer
          : 0,
      expiredAt,
    };
  }

  async verifyWebhookSignature(
    rawBody: string,
    headers: Headers,
    nowSecondsOverride?: number,
  ): Promise<boolean> {
    const parsedHeader = parseFintarSignatureHeader(
      headers.get("Fintar-Signature-V1"),
    );
    if (!parsedHeader) {
      return false;
    }

    const nowSeconds = nowSecondsOverride ?? this.nowSecondsFn();
    if (
      Math.abs(nowSeconds - parsedHeader.timestamp) >
      FINTAR_WEBHOOK_TOLERANCE_SECONDS
    ) {
      return false;
    }

    const signedPayload = `${parsedHeader.timestamp}.${rawBody}`;
    const expectedSignature = await hmacSha256Hex(
      this.webhookSecret,
      signedPayload,
    );
    return timingSafeEqualStrings(expectedSignature, parsedHeader.signatureHex);
  }

  parseWebhook(rawBody: string): ParsedWebhookEvent {
    return parseFintarWebhookPayload(rawBody);
  }
}

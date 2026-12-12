import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createFallbackPaymentAdapter,
  createPaymentAdapter,
} from "@/services/payment/factory";
import {
  DEFAULT_FINTAR_BASE_URL,
  FintarAdapter,
} from "@/services/payment/fintar.adapter";
import { MockPaymentAdapter } from "@/services/payment/mock.adapter";
import { TripayAdapter } from "@/services/payment/tripay.adapter";
import {
  getSupportedPaymentMethodsForProvider,
  SUPPORTED_PAYMENT_METHODS,
} from "@/services/payment/types";

const TEST_FINTAR_CONFIG = {
  apiKey: "ft_test_1234567890",
  webhookSecret: "whsec_test_secret_abc",
};

function signFintarWebhook(
  secret: string,
  timestamp: number,
  rawBody: string,
): string {
  const sig = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

describe("FintarAdapter & Payment Factory", () => {
  it("sends expected Bearer auth, Idempotency-Key, and JSON payload on createInvoice", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response(
        JSON.stringify({
          id: "ft_tx_99001",
          checkout_url: "https://pay.fintar.id/checkout/ft_tx_99001",
          expired_at: "2026-12-12T10:00:00.000Z",
          fee_customer: 1500,
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    };

    const adapter = new FintarAdapter({
      ...TEST_FINTAR_CONFIG,
      fetchFn: mockFetch,
    });

    const result = await adapter.createInvoice({
      orderCode: "INV-20261211-FINTAR1",
      amountIdr: 99000,
      method: "QRIS",
      customerName: "Chyntia Andita",
      customerEmail: "chyntia@example.com",
      itemName: "Paket 6 Bulan (chyntia-rian)",
      callbackUrl: "https://dearcupid.my.id/api/payments/webhooks/fintar",
      returnUrl: "https://dearcupid.my.id/dashboard/orders/INV-20261211-FINTAR1",
      expiredTimeUnix: 1_800_000_000,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${DEFAULT_FINTAR_BASE_URL}/v1/transactions`);
    expect(calls[0]?.init.method).toBe("POST");

    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.get("Authorization")).toBe(`Bearer ${TEST_FINTAR_CONFIG.apiKey}`);
    expect(headers.get("Idempotency-Key")).toBe("INV-20261211-FINTAR1");
    expect(headers.get("Content-Type")).toBe("application/json");

    const sentBody = JSON.parse(String(calls[0]?.init.body)) as Record<
      string,
      unknown
    >;
    expect(sentBody).toEqual({
      external_id: "INV-20261211-FINTAR1",
      order_items: [
        {
          name: "Paket 6 Bulan (chyntia-rian)",
          price: 99000,
          quantity: 1,
        },
      ],
      customer: {
        name: "Chyntia Andita",
        email: "chyntia@example.com",
      },
      payment_methods: ["qris"],
      return_url: "https://dearcupid.my.id/dashboard/orders/INV-20261211-FINTAR1",
    });

    expect(result).toEqual({
      gatewayRef: "ft_tx_99001",
      checkoutUrl: "https://pay.fintar.id/checkout/ft_tx_99001",
      qrUrl: undefined,
      payCode: undefined,
      feeCustomerIdr: 1500,
      expiredAt: "2026-12-12T10:00:00.000Z",
    });
  });

  it("supports custom baseUrl, omits payment_methods for unmapped channels, and falls back to expiredTimeUnix", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      calls.push({
        url: String(input),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return new Response(
        JSON.stringify({
          data: {
            id: "ft_tx_va_1",
            checkout_url: "https://sandbox.fintar.id/checkout/ft_tx_va_1",
          },
        }),
        { status: 200 },
      );
    };

    const adapter = new FintarAdapter({
      ...TEST_FINTAR_CONFIG,
      baseUrl: "https://sandbox.fintar.id/",
      fetchFn: mockFetch,
    });

    const expiredUnix = 1_800_000_000;
    const result = await adapter.createInvoice({
      orderCode: "INV-20261211-VA1",
      amountIdr: 149000,
      method: "BCAVA",
      customerName: "Rian",
      customerEmail: "rian@example.com",
      itemName: "Paket 12 Bulan",
      callbackUrl: "https://dearcupid.my.id/api/payments/webhooks/fintar",
      returnUrl: "https://dearcupid.my.id/dashboard/orders/INV-20261211-VA1",
      expiredTimeUnix: expiredUnix,
    });

    expect(calls[0]?.url).toBe("https://sandbox.fintar.id/v1/transactions");
    expect(calls[0]?.body.payment_methods).toBeUndefined();
    expect(result.gatewayRef).toBe("ft_tx_va_1");
    expect(result.expiredAt).toBe(new Date(expiredUnix * 1000).toISOString());
  });

  it("verifies Fintar-Signature-V1 strictly against tampering, replay window (>300s), and malformed headers", async () => {
    const fixedNow = 1_796_800_000;
    const adapter = new FintarAdapter({
      ...TEST_FINTAR_CONFIG,
      nowSecondsFn: () => fixedNow,
    });

    const rawBody = JSON.stringify({
      event: "payment.paid",
      id: "ft_tx_100",
      external_id: "INV-20261211-100",
      amount: 99000,
      payment_method: "QRIS",
    });

    const validHeader = signFintarWebhook(
      TEST_FINTAR_CONFIG.webhookSecret,
      fixedNow,
      rawBody,
    );

    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({ "Fintar-Signature-V1": validHeader }),
      ),
    ).toBe(true);

    // Exactly 300s tolerance boundary still passes
    const boundaryHeader = signFintarWebhook(
      TEST_FINTAR_CONFIG.webhookSecret,
      fixedNow - 300,
      rawBody,
    );
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({ "Fintar-Signature-V1": boundaryHeader }),
      ),
    ).toBe(true);

    // 1-byte tampered body fails
    const tamperedBody = rawBody.replace("99000", "99001");
    expect(
      await adapter.verifyWebhookSignature(
        tamperedBody,
        new Headers({ "Fintar-Signature-V1": validHeader }),
      ),
    ).toBe(false);

    // Timestamp older than 300s fails (anti-replay)
    const stalePastHeader = signFintarWebhook(
      TEST_FINTAR_CONFIG.webhookSecret,
      fixedNow - 301,
      rawBody,
    );
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({ "Fintar-Signature-V1": stalePastHeader }),
      ),
    ).toBe(false);

    // Future timestamp > 300s ahead fails (anti-replay)
    const staleFutureHeader = signFintarWebhook(
      TEST_FINTAR_CONFIG.webhookSecret,
      fixedNow + 301,
      rawBody,
    );
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({ "Fintar-Signature-V1": staleFutureHeader }),
      ),
    ).toBe(false);

    // Missing / malformed header fails
    expect(await adapter.verifyWebhookSignature(rawBody, new Headers())).toBe(false);
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({ "Fintar-Signature-V1": "v1=deadbeef" }),
      ),
    ).toBe(false);
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({ "Fintar-Signature-V1": `t=${fixedNow},v1=not-hex` }),
      ),
    ).toBe(false);
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({ "Fintar-Signature-V1": `t=abc,v1=${"0".repeat(64)}` }),
      ),
    ).toBe(false);
  });

  it("parses payment.paid, payment.expired, and payment.failed webhook payloads accurately", () => {
    const adapter = new FintarAdapter(TEST_FINTAR_CONFIG);

    const paid = adapter.parseWebhook(
      JSON.stringify({
        event: "payment.paid",
        data: {
          id: "ft_tx_paid",
          external_id: "INV-20261211-PAID",
          amount: 149000,
          payment_method: "qris",
          paid_at: "2026-12-11T09:15:00.000Z",
        },
      }),
    );
    expect(paid).toMatchObject({
      orderCode: "INV-20261211-PAID",
      gatewayRef: "ft_tx_paid",
      status: "paid",
      amountPaidIdr: 149000,
      paymentMethod: "QRIS",
      paidAt: "2026-12-11T09:15:00.000Z",
    });

    const expired = adapter.parseWebhook(
      JSON.stringify({
        event: "payment.expired",
        id: "ft_tx_exp",
        external_id: "INV-20261211-EXP",
        amount: 99000,
        payment_method: "bcava",
      }),
    );
    expect(expired.status).toBe("expired");
    expect(expired.paymentMethod).toBe("BCAVA");

    const failed = adapter.parseWebhook(
      JSON.stringify({
        status: "FAILED",
        id: "ft_tx_fail",
        external_id: "INV-20261211-FAIL",
        amount: 99000,
      }),
    );
    expect(failed.status).toBe("failed");

    // Official Fintar webhook payload (data.payment_request_id without data.id, status: "succeeded")
    const officialPayload = adapter.parseWebhook(
      JSON.stringify({
        id: "evt_9b2f81a7c4e5678901234567",
        type: "payment.paid",
        livemode: false,
        created_at: "2026-08-11T12:05:00+07:00",
        data: {
          payment_request_id: "payreq_9b2f81a7c4e5",
          external_id: "ORD-1234",
          merchant_ref: "INV-2026-001",
          amount: 150000,
          currency: "IDR",
          customer: { name: "Budi", email: "budi@toko.dev" },
          paid_at: "2026-08-11T12:04:58+07:00",
          status: "succeeded",
        },
      }),
    );
    expect(officialPayload).toMatchObject({
      orderCode: "ORD-1234",
      gatewayRef: "payreq_9b2f81a7c4e5",
      status: "paid",
      amountPaidIdr: 150000,
      paymentMethod: "UNKNOWN",
      paidAt: "2026-08-11T05:04:58.000Z",
    });

    // Status "succeeded" without envelope type and merchant_ref fallback when external_id absent
    const succeededFallback = adapter.parseWebhook(
      JSON.stringify({
        id: "evt_fallback_1",
        data: {
          merchant_ref: "INV-2026-002",
          amount: 99000,
          status: "succeeded",
        },
      }),
    );
    expect(succeededFallback).toMatchObject({
      orderCode: "INV-2026-002",
      gatewayRef: "evt_fallback_1",
      status: "paid",
      amountPaidIdr: 99000,
    });

    expect(() =>
      adapter.parseWebhook(
        JSON.stringify({
          event: "payment.pending",
          id: "ft_tx_pending",
          external_id: "INV-20261211-P",
        }),
      ),
    ).toThrow();
  });

  it("resolves primary and optional fallback adapters cleanly via factory", () => {
    const fintar = createPaymentAdapter({
      PAYMENT_PROVIDER: "fintar",
      FINTAR_API_KEY: TEST_FINTAR_CONFIG.apiKey,
      FINTAR_WEBHOOK_SECRET: TEST_FINTAR_CONFIG.webhookSecret,
    } as never);
    expect(fintar).toBeInstanceOf(FintarAdapter);
    expect(fintar.providerName).toBe("fintar");

    // No fallback configured -> returns null cleanly without throwing
    expect(
      createFallbackPaymentAdapter(
        {
          PAYMENT_PROVIDER: "fintar",
          PAYMENT_FALLBACK_PROVIDER: "",
        } as never,
        "fintar",
      ),
    ).toBeNull();

    // Same fallback as primary -> returns null
    expect(
      createFallbackPaymentAdapter(
        {
          PAYMENT_PROVIDER: "fintar",
          PAYMENT_FALLBACK_PROVIDER: "fintar",
        } as never,
        "fintar",
      ),
    ).toBeNull();

    // Different fallback configured -> instantiates fallback adapter
    const fallbackTripay = createFallbackPaymentAdapter(
      {
        PAYMENT_PROVIDER: "fintar",
        PAYMENT_FALLBACK_PROVIDER: "tripay",
        TRIPAY_ENV: "sandbox",
        TRIPAY_API_KEY: "DEV-key",
        TRIPAY_PRIVATE_KEY: "priv",
        TRIPAY_MERCHANT_CODE: "T0001",
      } as never,
      "fintar",
    );
    expect(fallbackTripay).toBeInstanceOf(TripayAdapter);

    const fallbackMock = createFallbackPaymentAdapter(
      {
        PAYMENT_PROVIDER: "fintar",
        PAYMENT_FALLBACK_PROVIDER: "mock",
        APP_BASE_URL: "https://dearcupid.my.id",
      } as never,
      "fintar",
    );
    expect(fallbackMock).toBeInstanceOf(MockPaymentAdapter);
  });

  it("filters supported payment methods for Fintar to QRIS and Virtual Account only (no E-Wallet)", () => {
    const fintarMethods = getSupportedPaymentMethodsForProvider("fintar");
    const fintarCodes = fintarMethods.map((m) => m.code);

    expect(fintarCodes).toContain("QRIS");
    expect(fintarCodes).toContain("BRIVA");
    expect(fintarCodes).toContain("BCAVA");
    expect(fintarCodes).toContain("MANDIRIVA");
    expect(fintarCodes).toContain("BNIVA");
    expect(fintarCodes).not.toContain("OVO");
    expect(fintarCodes).not.toContain("DANA");
    expect(fintarCodes).not.toContain("SHOPEEPAY");
    expect(fintarMethods.every((m) => m.group !== "E-Wallet")).toBe(true);

    expect(getSupportedPaymentMethodsForProvider("tripay")).toEqual(
      SUPPORTED_PAYMENT_METHODS,
    );
    expect(getSupportedPaymentMethodsForProvider("mock")).toEqual(
      SUPPORTED_PAYMENT_METHODS,
    );
  });
});

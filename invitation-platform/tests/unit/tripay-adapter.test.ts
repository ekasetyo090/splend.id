import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createPaymentGatewayAdapter } from "@/services/payment/factory";
import {
  MOCK_VALID_WEBHOOK_SIGNATURE,
  MockPaymentAdapter,
} from "@/services/payment/mock.adapter";
import { TripayAdapter } from "@/services/payment/tripay.adapter";

const TEST_CONFIG = {
  env: "sandbox" as const,
  apiKey: "DEV-test-api-key",
  privateKey: "private-key-secret-12345",
  merchantCode: "T9999",
};

function nodeHmacSha256(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

describe("TripayAdapter & PaymentGatewayAdapter", () => {
  it("computes HMAC-SHA256 createInvoice signature matching Tripay specification and maps response", async () => {
    const expiredTimeUnix = 1_800_000_000;
    const expectedSig = nodeHmacSha256(
      TEST_CONFIG.privateKey,
      `${TEST_CONFIG.merchantCode}INV-20261209-000199000`,
    );

    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      expect(String(url)).toBe(
        "https://tripay.co.id/api-sandbox/transaction/create",
      );
      expect(init?.method).toBe("POST");
      const headers = new Headers(init?.headers);
      expect(headers.get("Authorization")).toBe(`Bearer ${TEST_CONFIG.apiKey}`);

      const sentBody = JSON.parse(String(init?.body)) as {
        method: string;
        merchant_ref: string;
        amount: number;
        signature: string;
      };
      expect(sentBody.method).toBe("QRIS");
      expect(sentBody.merchant_ref).toBe("INV-20261209-0001");
      expect(sentBody.amount).toBe(99000);
      expect(sentBody.signature).toBe(expectedSig);

      return new Response(
        JSON.stringify({
          success: true,
          message: "Success",
          data: {
            reference: "DEV-T999900001",
            merchant_ref: "INV-20261209-0001",
            checkout_url: "https://tripay.co.id/checkout/DEV-T999900001",
            qr_url: "https://tripay.co.id/qr/DEV-T999900001",
            pay_code: null,
            fee_customer: 750,
            expired_time: expiredTimeUnix,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new TripayAdapter({
      ...TEST_CONFIG,
      fetchFn: fetchMock,
    });

    const result = await adapter.createInvoice({
      orderCode: "INV-20261209-0001",
      amountIdr: 99000,
      method: "QRIS",
      customerName: "Andi Pratama",
      customerEmail: "andi@example.com",
      itemName: "Paket 6 Bulan",
      callbackUrl: "https://app.example.com/api/payments/webhooks/tripay",
      returnUrl: "https://app.example.com/dashboard/orders/INV-20261209-0001",
      expiredTimeUnix,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      gatewayRef: "DEV-T999900001",
      checkoutUrl: "https://tripay.co.id/checkout/DEV-T999900001",
      qrUrl: "https://tripay.co.id/qr/DEV-T999900001",
      payCode: undefined,
      feeCustomerIdr: 750,
      expiredAt: new Date(expiredTimeUnix * 1000).toISOString(),
    });
  });

  it("uses production Tripay endpoint when env is production", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      expect(String(url)).toBe("https://tripay.co.id/api/transaction/create");
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            reference: "T999900002",
            checkout_url: "https://tripay.co.id/checkout/T999900002",
            fee_customer: 0,
            expired_time: 1_800_000_000,
          },
        }),
        { status: 200 },
      );
    });

    const adapter = new TripayAdapter({
      ...TEST_CONFIG,
      env: "production",
      fetchFn: fetchMock,
    });

    const result = await adapter.createInvoice({
      orderCode: "INV-PROD-1",
      amountIdr: 149000,
      method: "BRIVA",
      customerName: "Siti",
      customerEmail: "siti@example.com",
      itemName: "Paket 12 Bulan",
      callbackUrl: "https://app.example.com/api/payments/webhooks/tripay",
      returnUrl: "https://app.example.com/dashboard/orders/INV-PROD-1",
      expiredTimeUnix: 1_800_000_000,
    });

    expect(result.gatewayRef).toBe("T999900002");
  });

  it("verifies webhook HMAC-SHA256 signature strictly and rejects 1-byte body edits or wrong headers", async () => {
    const adapter = new TripayAdapter(TEST_CONFIG);
    const rawBody = JSON.stringify({
      reference: "DEV-T999900001",
      merchant_ref: "INV-20261209-0001",
      payment_method_code: "QRIS",
      total_amount: 99000,
      status: "PAID",
      paid_at: 1_796_780_000,
    });
    const validSig = nodeHmacSha256(TEST_CONFIG.privateKey, rawBody);

    // Valid signature + valid event header
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({
          "X-Callback-Event": "payment_status",
          "X-Callback-Signature": validSig,
        }),
      ),
    ).toBe(true);

    // Uppercase hex signature should also normalize cleanly if valid
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({
          "x-callback-event": "payment_status",
          "x-callback-signature": validSig.toUpperCase(),
        }),
      ),
    ).toBe(true);

    // 1-byte tampered body -> false
    const tamperedBody = rawBody.replace("99000", "99001");
    expect(
      await adapter.verifyWebhookSignature(
        tamperedBody,
        new Headers({
          "X-Callback-Event": "payment_status",
          "X-Callback-Signature": validSig,
        }),
      ),
    ).toBe(false);

    // Wrong X-Callback-Event -> false
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({
          "X-Callback-Event": "other_event",
          "X-Callback-Signature": validSig,
        }),
      ),
    ).toBe(false);

    // Missing signature -> false
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({
          "X-Callback-Event": "payment_status",
        }),
      ),
    ).toBe(false);

    // Invalid hex / forged signature -> false
    expect(
      await adapter.verifyWebhookSignature(
        rawBody,
        new Headers({
          "X-Callback-Event": "payment_status",
          "X-Callback-Signature": "0".repeat(64),
        }),
      ),
    ).toBe(false);
  });

  it("parses Tripay webhook statuses PAID, EXPIRED, and FAILED accurately", () => {
    const adapter = new TripayAdapter(TEST_CONFIG);

    const paid = adapter.parseWebhook(
      JSON.stringify({
        reference: "DEV-REF-1",
        merchant_ref: "INV-1",
        payment_method_code: "QRIS",
        total_amount: 99750,
        status: "PAID",
        paid_at: 1_796_780_000,
      }),
    );
    expect(paid.status).toBe("paid");
    expect(paid.orderCode).toBe("INV-1");
    expect(paid.gatewayRef).toBe("DEV-REF-1");
    expect(paid.amountPaidIdr).toBe(99750);
    expect(paid.paymentMethod).toBe("QRIS");
    expect(paid.paidAt).toBe(new Date(1_796_780_000 * 1000).toISOString());

    const expired = adapter.parseWebhook(
      JSON.stringify({
        reference: "DEV-REF-2",
        merchant_ref: "INV-2",
        payment_method: "BRIVA",
        amount_received: 99000,
        status: "EXPIRED",
        paid_at: null,
      }),
    );
    expect(expired.status).toBe("expired");
    expect(expired.paymentMethod).toBe("BRIVA");
    expect(expired.paidAt).toBeNull();

    const failed = adapter.parseWebhook(
      JSON.stringify({
        reference: "DEV-REF-3",
        merchant_ref: "INV-3",
        payment_method_code: "BCAVA",
        total_amount: 149000,
        status: "FAILED",
      }),
    );
    expect(failed.status).toBe("failed");
    expect(failed.paidAt).toBeNull();

    expect(() =>
      adapter.parseWebhook(
        JSON.stringify({
          reference: "DEV-REF-4",
          merchant_ref: "INV-4",
          status: "UNPAID",
        }),
      ),
    ).toThrow();
  });

  it("supports MockPaymentAdapter and resolves adapters via factory", async () => {
    const mockAdapter = createPaymentGatewayAdapter({
      PAYMENT_PROVIDER: "mock",
      APP_BASE_URL: "https://app.example.com/",
    } as never);

    expect(mockAdapter).toBeInstanceOf(MockPaymentAdapter);
    expect(mockAdapter.providerName).toBe("mock");

    const invoice = await mockAdapter.createInvoice({
      orderCode: "INV-MOCK-001",
      amountIdr: 99000,
      method: "QRIS",
      customerName: "Budi",
      customerEmail: "budi@example.com",
      itemName: "Paket 6 Bulan",
      callbackUrl: "https://app.example.com/api/payments/webhooks/tripay",
      returnUrl: "https://app.example.com/dashboard/orders/INV-MOCK-001",
      expiredTimeUnix: 1_800_000_000,
    });
    expect(invoice.gatewayRef).toBe("MOCK-INV-MOCK-001");
    expect(invoice.checkoutUrl).toBe(
      "https://app.example.com/dashboard/orders/INV-MOCK-001",
    );

    const samplePayload = JSON.stringify({
      reference: invoice.gatewayRef,
      merchant_ref: "INV-MOCK-001",
      payment_method_code: "QRIS",
      total_amount: 99000,
      status: "PAID",
      paid_at: 1_796_780_000,
    });

    expect(
      await mockAdapter.verifyWebhookSignature(
        samplePayload,
        new Headers({
          "X-Callback-Event": "payment_status",
          "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
        }),
      ),
    ).toBe(true);
    expect(
      await mockAdapter.verifyWebhookSignature(
        samplePayload,
        new Headers({
          "X-Callback-Event": "payment_status",
          "X-Callback-Signature": "forged-signature",
        }),
      ),
    ).toBe(false);

    const tripayAdapter = createPaymentGatewayAdapter({
      PAYMENT_PROVIDER: "tripay",
      TRIPAY_ENV: "sandbox",
      TRIPAY_API_KEY: "key",
      TRIPAY_PRIVATE_KEY: "priv",
      TRIPAY_MERCHANT_CODE: "T123",
    } as never);
    expect(tripayAdapter).toBeInstanceOf(TripayAdapter);
    expect(tripayAdapter.providerName).toBe("tripay");

    expect(() =>
      createPaymentGatewayAdapter({
        PAYMENT_PROVIDER: "unknown-gateway",
      } as never),
    ).toThrow();
  });
});

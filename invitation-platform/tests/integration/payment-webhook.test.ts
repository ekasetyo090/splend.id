import { createHmac } from "node:crypto";
import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { addMonthsUtc } from "@/core/pricing/lifecycle";
import {
  createDb,
  invitations,
  orders,
  passwordResetTokens,
  pendingRegistrations,
  promoCodes,
  sessions,
  users,
} from "@/db/client";
import { POST as createInvitationPost } from "@/pages/api/dashboard/invitations/index";
import { POST as checkoutPost } from "@/pages/api/payments/checkout";
import { GET as orderStatusGet } from "@/pages/api/payments/orders/[orderCode]";
import { POST as validatePromoPost } from "@/pages/api/payments/validate-promo";
import { POST as tripayWebhookPost } from "@/pages/api/payments/webhooks/tripay";
import { authMiddlewareHandler } from "@/services/auth/middleware";
import { createEmailProvider } from "@/services/email/factory";
import {
  clearMockEmailOutbox,
  getLatestMockEmailFor,
  getMockEmailOutbox,
} from "@/services/email/mock.provider";
import { MOCK_VALID_WEBHOOK_SIGNATURE } from "@/services/payment/mock.adapter";
import { processPaymentWebhook } from "@/services/payment/payment.service";
import { TripayAdapter } from "@/services/payment/tripay.adapter";
import { registerAndVerifyTestUser } from "./helpers/auth";

function createTestContext(
  request: Request,
  params: Record<string, string> = {},
): APIContext {
  const url = new URL(request.url);
  return {
    request,
    url,
    locals: { user: null } as App.Locals,
    params,
    props: {},
    redirect(path: string, status = 302) {
      return new Response(null, {
        status,
        headers: { Location: path },
      });
    },
  } as unknown as APIContext;
}

async function loginTestUser(email: string, name: string): Promise<string> {
  const { cookie } = await registerAndVerifyTestUser({ email, name });
  return cookie;
}

async function createDraftInvitation(
  cookie: string,
  slug: string,
): Promise<{ id: string; slug: string }> {
  const res = await createInvitationPost(
    createTestContext(
      new Request("https://test.example.com/api/dashboard/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          templateId: "the-wedding-times",
          slug,
        }),
      }),
    ),
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as {
    data: { invitation: { id: string; slug: string } };
  };
  return body.data.invitation;
}

async function createPendingOrder(params: {
  cookie: string;
  invitationId: string;
  planId: string;
  method?: string;
}) {
  const res = await checkoutPost(
    createTestContext(
      new Request("https://test.example.com/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: params.cookie },
        body: JSON.stringify({
          invitationId: params.invitationId,
          planId: params.planId,
          method: params.method ?? "QRIS",
        }),
      }),
    ),
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as {
    ok: true;
    data: {
      order: {
        id: string;
        orderCode: string;
        orderType: "activation" | "renewal";
        amountIdr: number;
        status: string;
        gatewayRef: string;
        checkoutUrl: string;
      };
    };
  };
  return body.data.order;
}

describe("Payment Checkout & Tripay Webhook Integration", () => {
  beforeEach(async () => {
    clearMockEmailOutbox();
    const db = createDb(env.DB);
    await db.delete(orders);
    await db.delete(promoCodes);
    await db.delete(invitations);
    await db.delete(sessions);
    await db.delete(passwordResetTokens);
    await db.delete(pendingRegistrations);
    await db.delete(users);
  });

  it("rejects forged webhook signatures with 401 and leaves order pending and invitation draft", async () => {
    const cookie = await loginTestUser("buyer1@example.com", "Buyer Satu");
    const inv = await createDraftInvitation(cookie, "buyer-satu-2027");
    const order = await createPendingOrder({
      cookie,
      invitationId: inv.id,
      planId: "plan-6m",
    });

    expect(order.status).toBe("pending");
    expect(order.orderType).toBe("activation");
    expect(order.amountIdr).toBe(99000);

    const payload = JSON.stringify({
      reference: order.gatewayRef,
      merchant_ref: order.orderCode,
      payment_method_code: "QRIS",
      total_amount: 99000,
      status: "PAID",
      paid_at: Math.floor(Date.now() / 1000),
    });

    // Forged signature -> 401
    const forgedRes = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": "forged-signature-attempt",
          },
          body: payload,
        }),
      ),
    );
    expect(forgedRes.status).toBe(401);

    // Wrong event header -> 401
    const wrongEventRes = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "wrong_event",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: payload,
        }),
      ),
    );
    expect(wrongEventRes.status).toBe(401);

    // Order & invitation remain unchanged
    const db = createDb(env.DB);
    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderCode, order.orderCode));
    const [invRow] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, inv.id));

    expect(orderRow?.status).toBe("pending");
    expect(invRow?.status).toBe("draft");
    expect(invRow?.expiresAt).toBeNull();
  });

  it("activates a new invitation on PAID webhook, sends 1 email, and is 100% idempotent on duplicate callbacks", async () => {
    const cookie = await loginTestUser("buyer2@example.com", "Buyer Dua");
    const inv = await createDraftInvitation(cookie, "buyer-dua-2027");
    const order = await createPendingOrder({
      cookie,
      invitationId: inv.id,
      planId: "plan-6m",
    });

    clearMockEmailOutbox();

    const paidAtUnix = Math.floor(Date.now() / 1000);
    const webhookBody = JSON.stringify({
      reference: order.gatewayRef,
      merchant_ref: order.orderCode,
      payment_method_code: "QRIS",
      total_amount: 99000,
      status: "PAID",
      paid_at: paidAtUnix,
    });

    // 1st valid PAID webhook
    const firstRes = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: webhookBody,
        }),
      ),
    );
    expect(firstRes.status).toBe(200);
    const firstBody = (await firstRes.json()) as {
      ok: true;
      data: { success: boolean; idempotent: boolean; status: string };
    };
    expect(firstBody.ok).toBe(true);
    expect(firstBody.data.success).toBe(true);
    expect(firstBody.data.idempotent).toBe(false);
    expect(firstBody.data.status).toBe("paid");

    const db = createDb(env.DB);
    const [invAfterFirst] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, inv.id));
    const [orderAfterFirst] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderCode, order.orderCode));

    expect(orderAfterFirst?.status).toBe("paid");
    expect(invAfterFirst?.status).toBe("published");
    expect(invAfterFirst?.planId).toBe("plan-6m");
    expect(invAfterFirst?.publishedAt).not.toBeNull();
    expect(invAfterFirst?.expiresAt).not.toBeNull();

    const expectedExpiresAt = addMonthsUtc(
      new Date(invAfterFirst!.publishedAt!),
      6,
    ).toISOString();
    expect(invAfterFirst?.expiresAt).toBe(expectedExpiresAt);

    // Exactly 1 confirmation email sent
    expect(getMockEmailOutbox()).toHaveLength(1);
    const emailSent = getLatestMockEmailFor("buyer2@example.com");
    expect(emailSent?.subject).toContain("buyer-dua-2027");
    expect(emailSent?.text).toContain(order.orderCode);

    // 2nd duplicate PAID webhook -> 200 idempotent, expires_at unchanged, no duplicate email
    const secondRes = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: webhookBody,
        }),
      ),
    );
    expect(secondRes.status).toBe(200);
    const secondBody = (await secondRes.json()) as {
      ok: true;
      data: { success: boolean; idempotent: boolean };
    };
    expect(secondBody.data.success).toBe(true);
    expect(secondBody.data.idempotent).toBe(true);

    const [invAfterSecond] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, inv.id));
    expect(invAfterSecond?.expiresAt).toBe(invAfterFirst?.expiresAt);
    expect(getMockEmailOutbox()).toHaveLength(1);
  });

  it("extends expires_at from current expires_at when renewing an active published invitation", async () => {
    const cookie = await loginTestUser("renewactive@example.com", "Active Owner");
    const inv = await createDraftInvitation(cookie, "renew-active-2027");
    const db = createDb(env.DB);

    const originalPublishedAt = "2026-10-01T00:00:00.000Z";
    const originalExpiresAt = "2027-04-01T00:00:00.000Z"; // still active in future

    await db
      .update(invitations)
      .set({
        status: "published",
        planId: "plan-6m",
        publishedAt: originalPublishedAt,
        expiresAt: originalExpiresAt,
      })
      .where(eq(invitations.id, inv.id));

    const order = await createPendingOrder({
      cookie,
      invitationId: inv.id,
      planId: "plan-12m",
      method: "BRIVA",
    });
    expect(order.orderType).toBe("renewal");
    expect(order.amountIdr).toBe(149000);

    const webhookBody = JSON.stringify({
      reference: order.gatewayRef,
      merchant_ref: order.orderCode,
      payment_method_code: "BRIVA",
      total_amount: 149000,
      status: "PAID",
      paid_at: Math.floor(Date.now() / 1000),
    });

    const res = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: webhookBody,
        }),
      ),
    );
    expect(res.status).toBe(200);

    const [updatedInv] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, inv.id));

    expect(updatedInv?.status).toBe("published");
    expect(updatedInv?.planId).toBe("plan-12m");
    expect(updatedInv?.publishedAt).toBe(originalPublishedAt);
    // 2027-04-01 + 12 months = 2028-04-01
    expect(updatedInv?.expiresAt).toBe("2028-04-01T00:00:00.000Z");
  });

  it("restarts expires_at from now and restores published status when renewing an expired invitation", async () => {
    const cookie = await loginTestUser("renewexpired@example.com", "Expired Owner");
    const inv = await createDraftInvitation(cookie, "renew-expired-2027");
    const db = createDb(env.DB);

    const originalPublishedAt = "2025-01-01T00:00:00.000Z";
    const pastExpiresAt = "2025-07-01T00:00:00.000Z";

    await db
      .update(invitations)
      .set({
        status: "expired",
        planId: "plan-6m",
        publishedAt: originalPublishedAt,
        expiresAt: pastExpiresAt,
      })
      .where(eq(invitations.id, inv.id));

    const order = await createPendingOrder({
      cookie,
      invitationId: inv.id,
      planId: "plan-6m",
      method: "BCAVA",
    });
    expect(order.orderType).toBe("renewal");

    const now = new Date("2026-12-09T12:00:00.000Z");
    const privateKey = "tripay-live-test-key";
    const tripayAdapter = new TripayAdapter({
      env: "sandbox",
      apiKey: "DEV-key",
      privateKey,
      merchantCode: "T0001",
    });

    const webhookBody = JSON.stringify({
      reference: "DEV-TRIPAY-EXP-RENEW",
      merchant_ref: order.orderCode,
      payment_method_code: "BCAVA",
      total_amount: 99000,
      status: "PAID",
      paid_at: Math.floor(now.getTime() / 1000),
    });
    const hmacSig = createHmac("sha256", privateKey)
      .update(webhookBody)
      .digest("hex");

    const result = await processPaymentWebhook({
      db,
      rawDb: env.DB,
      paymentAdapter: tripayAdapter,
      emailProvider: createEmailProvider(env as never),
      rawBody: webhookBody,
      headers: new Headers({
        "X-Callback-Event": "payment_status",
        "X-Callback-Signature": hmacSig,
      }),
      baseUrl: "https://test.example.com",
      now,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.idempotent).toBe(false);
    }

    const [updatedInv] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, inv.id));

    expect(updatedInv?.status).toBe("published");
    expect(updatedInv?.publishedAt).toBe(originalPublishedAt);
    expect(updatedInv?.expiresAt).toBe("2027-06-09T12:00:00.000Z");
  });

  it("marks order expired on EXPIRED webhook without publishing draft, and enforces anti-IDOR on orders", async () => {
    const cookieA = await loginTestUser("ownera@example.com", "Owner A");
    const cookieB = await loginTestUser("otherb@example.com", "Other B");

    const invA = await createDraftInvitation(cookieA, "owner-a-order-2027");
    const orderA = await createPendingOrder({
      cookie: cookieA,
      invitationId: invA.id,
      planId: "plan-6m",
    });

    // Owner A can view their order
    const getOwnRes = await orderStatusGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/payments/orders/${orderA.orderCode}`,
          { headers: { Cookie: cookieA } },
        ),
        { orderCode: orderA.orderCode },
      ),
    );
    expect(getOwnRes.status).toBe(200);

    // User B cannot view User A's order or checkout User A's invitation
    const getOtherRes = await orderStatusGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/payments/orders/${orderA.orderCode}`,
          { headers: { Cookie: cookieB } },
        ),
        { orderCode: orderA.orderCode },
      ),
    );
    expect([403, 404]).toContain(getOtherRes.status);

    const checkoutOtherRes = await checkoutPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookieB },
          body: JSON.stringify({
            invitationId: invA.id,
            planId: "plan-6m",
            method: "QRIS",
          }),
        }),
      ),
    );
    expect([403, 404]).toContain(checkoutOtherRes.status);

    // EXPIRED webhook updates order to expired, keeps invitation as draft
    const expiredRes = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: JSON.stringify({
            reference: orderA.gatewayRef,
            merchant_ref: orderA.orderCode,
            payment_method_code: "QRIS",
            total_amount: 99000,
            status: "EXPIRED",
            paid_at: null,
          }),
        }),
      ),
    );
    expect(expiredRes.status).toBe(200);

    const db = createDb(env.DB);
    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderCode, orderA.orderCode));
    const [invRow] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, invA.id));

    expect(orderRow?.status).toBe("expired");
    expect(invRow?.status).toBe("draft");
    expect(invRow?.expiresAt).toBeNull();
  });

  it("validates promo codes server-side, applies discount to checkout order, increments used_count once on PAID webhook, and rejects invalid/expired/exhausted promos", async () => {
    const db = createDb(env.DB);
    const cookie = await loginTestUser("promobuyer@example.com", "Promo Buyer");
    const inv = await createDraftInvitation(cookie, "promo-buyer-2027");
    const nowIso = new Date().toISOString();

    // Protect /api/payments/validate-promo against unauthenticated callers
    const unauthValidateRes = (await authMiddlewareHandler(
      createTestContext(
        new Request("https://test.example.com/api/payments/validate-promo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId: "plan-6m", promoCode: "HEMAT30" }),
        }),
      ),
      async () => new Response("ok"),
    )) as Response;
    expect(unauthValidateRes.status).toBe(401);

    await db.insert(promoCodes).values([
      {
        id: "promo-valid-1",
        code: "HEMAT30",
        description: "Diskon 30% maks 25rb",
        discountType: "percent",
        discountValue: 30,
        maxDiscountIdr: 25_000,
        minOrderIdr: 50_000,
        maxUses: 10,
        usedCount: 0,
        startsAt: null,
        expiresAt: "2099-01-01T00:00:00.000Z",
        isActive: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: "promo-expired-1",
        code: "EXPIRED10",
        description: "Kadaluarsa",
        discountType: "percent",
        discountValue: 10,
        maxDiscountIdr: null,
        minOrderIdr: 0,
        maxUses: null,
        usedCount: 0,
        startsAt: null,
        expiresAt: "2020-01-01T00:00:00.000Z",
        isActive: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: "promo-exhausted-1",
        code: "HABIS20",
        description: "Kuota habis",
        discountType: "fixed",
        discountValue: 20_000,
        maxDiscountIdr: null,
        minOrderIdr: 0,
        maxUses: 5,
        usedCount: 5,
        startsAt: null,
        expiresAt: null,
        isActive: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: "promo-inactive-1",
        code: "NONAKTIF",
        description: "Nonaktif",
        discountType: "fixed",
        discountValue: 15_000,
        maxDiscountIdr: null,
        minOrderIdr: 0,
        maxUses: null,
        usedCount: 0,
        startsAt: null,
        expiresAt: null,
        isActive: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ]);

    // 1. Validate promo preview
    const validateRes = await validatePromoPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/validate-promo", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookie },
          body: JSON.stringify({ planId: "plan-6m", promoCode: " hemat30 " }),
        }),
      ),
    );
    expect(validateRes.status).toBe(200);
    const validateBody = (await validateRes.json()) as {
      ok: true;
      data: {
        promoCode: string;
        originalAmountIdr: number;
        discountIdr: number;
        finalAmountIdr: number;
      };
    };
    // 30% of 99,000 = 29,700 -> capped at 25,000 -> final = 74,000
    expect(validateBody.data).toMatchObject({
      promoCode: "HEMAT30",
      originalAmountIdr: 99_000,
      discountIdr: 25_000,
      finalAmountIdr: 74_000,
    });

    // 2. Reject invalid / expired / exhausted / inactive promos on checkout with 400
    for (const badCode of ["EXPIRED10", "HABIS20", "NONAKTIF", "TIDAKADA"]) {
      const badCheckout = await checkoutPost(
        createTestContext(
          new Request("https://test.example.com/api/payments/checkout", {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify({
              invitationId: inv.id,
              planId: "plan-6m",
              method: "QRIS",
              promoCode: badCode,
            }),
          }),
        ),
      );
      expect(badCheckout.status).toBe(400);
    }

    // 3. Valid checkout with promoCode (even if client attempts to send forged discount/amount, server ignores it)
    const checkoutRes = await checkoutPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookie },
          body: JSON.stringify({
            invitationId: inv.id,
            planId: "plan-6m",
            method: "QRIS",
            promoCode: "hemat30",
            amountIdr: 1000,
            discountIdr: 98000,
          }),
        }),
      ),
    );
    expect(checkoutRes.status).toBe(201);
    const checkoutBody = (await checkoutRes.json()) as {
      data: {
        order: {
          orderCode: string;
          amountIdr: number;
          promoCode: string | null;
          discountIdr: number;
          gatewayRef: string;
        };
      };
    };
    expect(checkoutBody.data.order.amountIdr).toBe(74_000);
    expect(checkoutBody.data.order.promoCode).toBe("HEMAT30");
    expect(checkoutBody.data.order.discountIdr).toBe(25_000);

    // used_count is still 0 while order is pending
    const [promoBeforePaid] = await db
      .select()
      .from(promoCodes)
      .where(eq(promoCodes.code, "HEMAT30"));
    expect(promoBeforePaid?.usedCount).toBe(0);

    const paidPayload = JSON.stringify({
      reference: checkoutBody.data.order.gatewayRef,
      merchant_ref: checkoutBody.data.order.orderCode,
      payment_method_code: "QRIS",
      total_amount: 74_000,
      status: "PAID",
      paid_at: Math.floor(Date.now() / 1000),
    });

    // 4. First PAID webhook increments used_count to 1
    const paidRes1 = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: paidPayload,
        }),
      ),
    );
    expect(paidRes1.status).toBe(200);

    const [promoAfterPaid1] = await db
      .select()
      .from(promoCodes)
      .where(eq(promoCodes.code, "HEMAT30"));
    expect(promoAfterPaid1?.usedCount).toBe(1);

    // 5. Duplicate PAID webhook MUST NOT increment used_count again
    const paidRes2 = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: paidPayload,
        }),
      ),
    );
    expect(paidRes2.status).toBe(200);
    const paidRes2Body = (await paidRes2.json()) as {
      data: { idempotent: boolean };
    };
    expect(paidRes2Body.data.idempotent).toBe(true);

    const [promoAfterPaid2] = await db
      .select()
      .from(promoCodes)
      .where(eq(promoCodes.code, "HEMAT30"));
    expect(promoAfterPaid2?.usedCount).toBe(1);
  });
});

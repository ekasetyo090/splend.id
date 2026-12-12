import { createHmac } from "node:crypto";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import reactRenderer from "@astrojs/react/server.js";
import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  creditBundles,
  creditOrders,
  creditTransactions,
  invitations,
  orders,
  passwordResetTokens,
  pendingRegistrations,
  plans,
  promoCodes,
  sessions,
  users,
} from "@/db/client";
import { SEED_CREDIT_BUNDLES, SEED_PLANS } from "@/db/seed-data";
import {
  GET as adminBundlesGet,
  POST as adminBundlesPost,
} from "@/pages/api/admin/credit-bundles/index";
import {
  DELETE as adminBundleDelete,
  PATCH as adminBundlePatch,
} from "@/pages/api/admin/credit-bundles/[id]";
import { GET as adminOverviewGet } from "@/pages/api/admin/overview";
import { POST as adminPlansPost } from "@/pages/api/admin/plans/index";
import { PATCH as adminPlanPatch } from "@/pages/api/admin/plans/[id]";
import { GET as adminUsersGet } from "@/pages/api/admin/users/index";
import { POST as adminUserCreditsPost } from "@/pages/api/admin/users/[id]/credits";
import { PATCH as adminUserPartnerPatch } from "@/pages/api/admin/users/[id]/partner";
import { POST as creditCheckoutPost } from "@/pages/api/credits/checkout";
import { GET as creditsMeGet } from "@/pages/api/credits/me";
import { POST as creditMockCompletePost } from "@/pages/api/credits/mock-complete";
import { POST as creditRedeemPost } from "@/pages/api/credits/redeem";
import { POST as createInvitationPost } from "@/pages/api/dashboard/invitations/index";
import { PATCH as partnerBrandingPatch } from "@/pages/api/dashboard/partner-branding";
import { POST as fintarWebhookPost } from "@/pages/api/payments/webhooks/fintar";
import { POST as tripayWebhookPost } from "@/pages/api/payments/webhooks/tripay";
import { GET as publicPlansGet } from "@/pages/api/public/plans";
import DashboardPage from "@/pages/dashboard/index.astro";
import PublicInvitationPage from "@/pages/u/[slug].astro";
import { authMiddlewareHandler } from "@/services/auth/middleware";
import type { AppEnv } from "@/services/config/env";
import {
  clearMockEmailOutbox,
  getLatestMockEmailFor,
} from "@/services/email/mock.provider";
import { MOCK_VALID_WEBHOOK_SIGNATURE } from "@/services/payment/mock.adapter";
import { registerAndVerifyTestUser } from "./helpers/auth";

function createTestContext(
  request: Request,
  params: Record<string, string> = {},
  locals: Partial<App.Locals> = { user: null },
): APIContext {
  const url = new URL(request.url);
  return {
    request,
    url,
    locals: { user: null, ...locals } as App.Locals,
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

async function cleanupCreditsTestState() {
  clearMockEmailOutbox();
  const db = createDb(env.DB);
  await db.delete(creditTransactions);
  await db.delete(creditOrders);
  await db.delete(orders);
  await db.delete(promoCodes);
  await db.delete(invitations);
  await db.delete(sessions);
  await db.delete(passwordResetTokens);
  await db.delete(pendingRegistrations);
  await db.delete(users);

  await env.DB.prepare(
    "DELETE FROM plans WHERE id NOT IN ('plan-6m', 'plan-12m')",
  ).run();
  for (const plan of SEED_PLANS) {
    await env.DB.prepare(
      `INSERT INTO plans (id, name, price_idr, original_price_idr, promo_label, duration_months, max_photos, allow_custom_music, credit_cost, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         price_idr = excluded.price_idr,
         original_price_idr = excluded.original_price_idr,
         promo_label = excluded.promo_label,
         duration_months = excluded.duration_months,
         max_photos = excluded.max_photos,
         allow_custom_music = excluded.allow_custom_music,
         credit_cost = excluded.credit_cost,
         is_active = excluded.is_active`,
    )
      .bind(
        plan.id,
        plan.name,
        plan.priceIdr,
        plan.originalPriceIdr,
        plan.promoLabel,
        plan.durationMonths,
        plan.maxPhotos,
        plan.allowCustomMusic,
        plan.creditCost,
        plan.isActive,
      )
      .run();
  }

  await env.DB.prepare(
    "DELETE FROM credit_bundles WHERE id NOT IN ('wo-5-credits', 'wo-10-credits')",
  ).run();
  const nowIso = new Date().toISOString();
  for (const bundle of SEED_CREDIT_BUNDLES) {
    await env.DB.prepare(
      `INSERT INTO credit_bundles (id, name, description, credits, price_idr, original_price_idr, promo_label, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         description = excluded.description,
         credits = excluded.credits,
         price_idr = excluded.price_idr,
         original_price_idr = excluded.original_price_idr,
         promo_label = excluded.promo_label,
         is_active = excluded.is_active,
         updated_at = excluded.updated_at`,
    )
      .bind(
        bundle.id,
        bundle.name,
        bundle.description,
        bundle.credits,
        bundle.priceIdr,
        bundle.originalPriceIdr,
        bundle.promoLabel,
        bundle.isActive,
        nowIso,
        nowIso,
      )
      .run();
  }
}

async function createAdminAndClientCookies() {
  const db = createDb(env.DB);
  const adminReg = await registerAndVerifyTestUser({
    email: "admin-credits@example.com",
    name: "Admin Kredit",
  });
  await db
    .update(users)
    .set({ role: "admin" })
    .where(eq(users.id, adminReg.user.id));

  const clientReg = await registerAndVerifyTestUser({
    email: "wo-partner@example.com",
    name: "Atelier Mitra WO",
  });

  return { admin: adminReg, client: clientReg };
}

async function createDraftInvitation(cookie: string, slug: string) {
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

describe("Partner Credit Bundles & Credit Redemption Integration", () => {
  beforeEach(async () => {
    await cleanupCreditsTestState();
  });

  afterAll(async () => {
    await cleanupCreditsTestState();
  });

  it("blocks unauthenticated and non-admin callers on /api/credits/* and admin credit endpoints", async () => {
    const { client } = await createAdminAndClientCookies();

    for (const path of [
      "/api/credits/me",
      "/api/credits/checkout",
      "/api/credits/redeem",
      "/api/credits/mock-complete",
    ]) {
      const unauthMwRes = await authMiddlewareHandler(
        createTestContext(new Request(`https://test.example.com${path}`)),
        async () => new Response("should not reach", { status: 200 }),
      );
      expect(unauthMwRes).toBeInstanceOf(Response);
      expect((unauthMwRes as Response).status).toBe(401);
    }

    const meUnauth = await creditsMeGet(
      createTestContext(new Request("https://test.example.com/api/credits/me")),
    );
    expect(meUnauth.status).toBe(401);

    const bundlesUnauth = await adminBundlesGet(
      createTestContext(
        new Request("https://test.example.com/api/admin/credit-bundles"),
      ),
    );
    expect(bundlesUnauth.status).toBe(401);

    const bundlesClient = await adminBundlesGet(
      createTestContext(
        new Request("https://test.example.com/api/admin/credit-bundles", {
          headers: { Cookie: client.cookie },
        }),
      ),
    );
    expect(bundlesClient.status).toBe(403);

    const bundleCreateClient = await adminBundlesPost(
      createTestContext(
        new Request("https://test.example.com/api/admin/credit-bundles", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            id: "wo-hack",
            name: "Hack Bundle",
            credits: 10,
            priceIdr: 50_000,
          }),
        }),
      ),
    );
    expect(bundleCreateClient.status).toBe(403);

    const adjustClient = await adminUserCreditsPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${client.user.id}/credits`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Cookie: client.cookie,
            },
            body: JSON.stringify({ delta: 50, note: "Self credit hack" }),
          },
        ),
        { id: client.user.id },
      ),
    );
    expect(adjustClient.status).toBe(403);
  });

  it("allows admin CRUD on credit bundles, plan creditCost, manual adjustments, and prevents negative balance", async () => {
    const db = createDb(env.DB);
    const { admin, client } = await createAdminAndClientCookies();

    // 1. Admin creates new bundle & rejects duplicate ID with 409
    const createRes = await adminBundlesPost(
      createTestContext(
        new Request("https://test.example.com/api/admin/credit-bundles", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: admin.cookie,
          },
          body: JSON.stringify({
            id: "wo-20-credits",
            name: "Paket Mitra 20 Kredit",
            description: "Khusus WO volume tinggi",
            credits: 20,
            priceIdr: 900_000,
            originalPriceIdr: 1_980_000,
            promoLabel: "SUPER HEMAT",
            isActive: 1,
          }),
        }),
      ),
    );
    expect(createRes.status).toBe(201);

    const dupRes = await adminBundlesPost(
      createTestContext(
        new Request("https://test.example.com/api/admin/credit-bundles", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: admin.cookie,
          },
          body: JSON.stringify({
            id: "wo-20-credits",
            name: "Duplicate",
            credits: 5,
            priceIdr: 200_000,
          }),
        }),
      ),
    );
    expect(dupRes.status).toBe(409);

    // 2. Admin patches bundle and later deletes unused bundle
    const patchRes = await adminBundlePatch(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/credit-bundles/wo-20-credits",
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Cookie: admin.cookie,
            },
            body: JSON.stringify({
              priceIdr: 850_000,
              isActive: 0,
            }),
          },
        ),
        { id: "wo-20-credits" },
      ),
    );
    expect(patchRes.status).toBe(200);
    const [updatedBundle] = await db
      .select()
      .from(creditBundles)
      .where(eq(creditBundles.id, "wo-20-credits"));
    expect(updatedBundle?.priceIdr).toBe(850_000);
    expect(updatedBundle?.isActive).toBe(0);

    const deleteUnusedRes = await adminBundleDelete(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/credit-bundles/wo-20-credits",
          {
            method: "DELETE",
            headers: { Cookie: admin.cookie },
          },
        ),
        { id: "wo-20-credits" },
      ),
    );
    expect(deleteUnusedRes.status).toBe(200);

    // 3. Admin sets creditCost on plans & GET /api/public/plans exposes creditCost
    const createPlanRes = await adminPlansPost(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: admin.cookie,
          },
          body: JSON.stringify({
            id: "plan-24m",
            name: "Paket 24 Bulan",
            priceIdr: 249_000,
            durationMonths: 24,
            maxPhotos: 25,
            allowCustomMusic: 1,
            creditCost: 3,
            isActive: 1,
          }),
        }),
      ),
    );
    expect(createPlanRes.status).toBe(201);

    const publicPlansRes = await publicPlansGet(
      createTestContext(
        new Request("https://test.example.com/api/public/plans"),
      ),
    );
    expect(publicPlansRes.status).toBe(200);
    const publicPlansBody = (await publicPlansRes.json()) as {
      data: { plans: Array<{ id: string; creditCost: number | null }> };
    };
    const plan24 = publicPlansBody.data.plans.find((p) => p.id === "plan-24m");
    expect(plan24?.creditCost).toBe(3);

    const clearCreditCostRes = await adminPlanPatch(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans/plan-24m", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Cookie: admin.cookie,
          },
          body: JSON.stringify({ creditCost: null }),
        }),
        { id: "plan-24m" },
      ),
    );
    expect(clearCreditCostRes.status).toBe(200);
    const [clearedPlan] = await db
      .select()
      .from(plans)
      .where(eq(plans.id, "plan-24m"));
    expect(clearedPlan?.creditCost).toBeNull();

    // 4. Admin manual credit adjustment + negative balance guard
    const addCreditsRes = await adminUserCreditsPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${client.user.id}/credits`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Cookie: admin.cookie,
            },
            body: JSON.stringify({
              delta: 4,
              note: "Bonus kredit onboarding mitra",
            }),
          },
        ),
        { id: client.user.id },
      ),
    );
    expect(addCreditsRes.status).toBe(200);
    const addBody = (await addCreditsRes.json()) as {
      data: { user: { creditBalance: number }; transaction: { balanceAfter: number } };
    };
    expect(addBody.data.user.creditBalance).toBe(4);
    expect(addBody.data.transaction.balanceAfter).toBe(4);

    // Attempt subtracting more than available -> 400
    const negativeRes = await adminUserCreditsPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${client.user.id}/credits`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Cookie: admin.cookie,
            },
            body: JSON.stringify({
              delta: -10,
              note: "Koreksi tidak valid",
            }),
          },
        ),
        { id: client.user.id },
      ),
    );
    expect(negativeRes.status).toBe(400);

    // Valid subtraction -> 200
    const subCreditsRes = await adminUserCreditsPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${client.user.id}/credits`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Cookie: admin.cookie,
            },
            body: JSON.stringify({
              delta: -1,
              note: "Koreksi admin minus 1",
            }),
          },
        ),
        { id: client.user.id },
      ),
    );
    expect(subCreditsRes.status).toBe(200);

    const adminUsersRes = await adminUsersGet(
      createTestContext(
        new Request("https://test.example.com/api/admin/users", {
          headers: { Cookie: admin.cookie },
        }),
      ),
    );
    expect(adminUsersRes.status).toBe(200);
    const usersBody = (await adminUsersRes.json()) as {
      data: { users: Array<{ id: string; creditBalance: number }> };
    };
    const partnerRow = usersBody.data.users.find((u) => u.id === client.user.id);
    expect(partnerRow?.creditBalance).toBe(3);

    const ledgerRows = await db
      .select()
      .from(creditTransactions)
      .where(eq(creditTransactions.userId, client.user.id));
    expect(ledgerRows).toHaveLength(2);
  });

  it("handles bundle checkout, BUNDLE_IN_USE delete guard, Fintar/Tripay idempotent webhooks, and active method guard", async () => {
    const db = createDb(env.DB);
    const { admin, client } = await createAdminAndClientCookies();

    // 1. Reject E-Wallet on /api/credits/checkout when PAYMENT_PROVIDER === 'fintar'
    const envRecord = env as unknown as Record<string, unknown>;
    const previousProvider = envRecord.PAYMENT_PROVIDER;
    envRecord.PAYMENT_PROVIDER = "fintar";
    try {
      const ewalletRes = await creditCheckoutPost(
        createTestContext(
          new Request("https://test.example.com/api/credits/checkout", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Cookie: client.cookie,
            },
            body: JSON.stringify({
              bundleId: "wo-5-credits",
              method: "OVO",
            }),
          }),
        ),
      );
      expect(ewalletRes.status).toBe(400);
      const errBody = (await ewalletRes.json()) as {
        error: { code: string; message: string };
      };
      expect(errBody.error.code).toBe("PAYMENT_METHOD_UNAVAILABLE");
      expect(errBody.error.message).not.toMatch(/\b(Fintar|Tripay)\b/i);
    } finally {
      envRecord.PAYMENT_PROVIDER = previousProvider;
    }

    // 2. Partner creates credit bundle checkout
    const checkoutRes = await creditCheckoutPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/checkout", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            bundleId: "wo-5-credits",
            method: "QRIS",
          }),
        }),
      ),
    );
    expect(checkoutRes.status).toBe(201);
    const checkoutBody = (await checkoutRes.json()) as {
      data: {
        orderCode: string;
        creditsAmount: number;
        amountIdr: number;
        status: string;
      };
    };
    expect(checkoutBody.data.orderCode).toMatch(/^CRD-\d{8}-/);
    expect(checkoutBody.data.creditsAmount).toBe(5);
    expect(checkoutBody.data.amountIdr).toBe(275_000);
    expect(checkoutBody.data.status).toBe("pending");

    // 3. Deleting wo-5-credits is now rejected with 409 BUNDLE_IN_USE
    const deleteInUseRes = await adminBundleDelete(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/credit-bundles/wo-5-credits",
          {
            method: "DELETE",
            headers: { Cookie: admin.cookie },
          },
        ),
        { id: "wo-5-credits" },
      ),
    );
    expect(deleteInUseRes.status).toBe(409);

    // 4. Official Fintar webhook marks credit order paid & grants +5 credits atomically
    const fintarSecret =
      (env as unknown as AppEnv).FINTAR_WEBHOOK_SECRET ??
      "whsec_integration_test_secret";
    const nowSec = Math.floor(Date.now() / 1000);
    const fintarPayload = JSON.stringify({
      id: "evt_credit_paid_001",
      type: "payment.paid",
      livemode: false,
      created_at: new Date(nowSec * 1000).toISOString(),
      data: {
        payment_request_id: "payreq_credit_001",
        external_id: checkoutBody.data.orderCode,
        merchant_ref: checkoutBody.data.orderCode,
        amount: 275_000,
        currency: "IDR",
        paid_at: new Date(nowSec * 1000).toISOString(),
        status: "succeeded",
      },
    });
    const sig = createHmac("sha256", fintarSecret)
      .update(`${nowSec}.${fintarPayload}`)
      .digest("hex");

    const webhookRes = await fintarWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/fintar", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Fintar-Signature-V1": `t=${nowSec},v1=${sig}`,
          },
          body: fintarPayload,
        }),
      ),
    );
    expect(webhookRes.status).toBe(200);
    const webhookBody = (await webhookRes.json()) as {
      data: { idempotent: boolean; status: string };
    };
    expect(webhookBody.data.status).toBe("paid");
    expect(webhookBody.data.idempotent).toBe(false);

    const [afterPaidUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, client.user.id));
    expect(afterPaidUser?.creditBalance).toBe(5);
    expect(getLatestMockEmailFor("wo-partner@example.com")?.subject).toContain(
      "Kredit Mitra",
    );

    // 5. Duplicate Fintar PAID webhook is strictly idempotent (no double credits!)
    const dupWebhookRes = await fintarWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/fintar", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Fintar-Signature-V1": `t=${nowSec},v1=${sig}`,
          },
          body: fintarPayload,
        }),
      ),
    );
    expect(dupWebhookRes.status).toBe(200);
    const dupBody = (await dupWebhookRes.json()) as {
      data: { idempotent: boolean; status: string };
    };
    expect(dupBody.data.idempotent).toBe(true);

    const [afterDupUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, client.user.id));
    expect(afterDupUser?.creditBalance).toBe(5);

    const txAfterDup = await db
      .select()
      .from(creditTransactions)
      .where(eq(creditTransactions.userId, client.user.id));
    expect(txAfterDup).toHaveLength(1);
    expect(txAfterDup[0]?.type).toBe("bundle_purchase");
    expect(txAfterDup[0]?.delta).toBe(5);

    // 6. Tripay webhook also works idempotently for a second bundle order
    const checkout2Res = await creditCheckoutPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/checkout", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            bundleId: "wo-5-credits",
            method: "QRIS",
          }),
        }),
      ),
    );
    expect(checkout2Res.status).toBe(201);
    const checkout2Body = (await checkout2Res.json()) as {
      data: { orderCode: string; gatewayRef: string };
    };
    const tripayPayload = JSON.stringify({
      reference: checkout2Body.data.gatewayRef,
      merchant_ref: checkout2Body.data.orderCode,
      payment_method_code: "QRIS",
      total_amount: 275_000,
      status: "PAID",
      paid_at: nowSec,
    });
    const tripayRes = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: tripayPayload,
        }),
      ),
    );
    expect(tripayRes.status).toBe(200);
    const tripayDupRes = await tripayWebhookPost(
      createTestContext(
        new Request("https://test.example.com/api/payments/webhooks/tripay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Callback-Event": "payment_status",
            "X-Callback-Signature": MOCK_VALID_WEBHOOK_SIGNATURE,
          },
          body: tripayPayload,
        }),
      ),
    );
    expect(tripayDupRes.status).toBe(200);
    expect(
      ((await tripayDupRes.json()) as { data: { idempotent: boolean } }).data
        .idempotent,
    ).toBe(true);

    const [afterTripayUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, client.user.id));
    expect(afterTripayUser?.creditBalance).toBe(10);
  });

  it("redeems credits atomically for activation and renewal without revenue double-counting and enforces IDOR/insufficient guards", async () => {
    const db = createDb(env.DB);
    const { admin, client } = await createAdminAndClientCookies();
    const otherUser = await registerAndVerifyTestUser({
      email: "user-b@example.com",
      name: "User B",
    });

    // Purchase wo-5-credits via mock-complete -> 5 credits, Rp 275.000 revenue
    const checkoutRes = await creditCheckoutPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/checkout", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            bundleId: "wo-5-credits",
            method: "QRIS",
          }),
        }),
      ),
    );
    expect(checkoutRes.status).toBe(201);
    const { orderCode: bundleOrderCode } = (
      (await checkoutRes.json()) as { data: { orderCode: string } }
    ).data;

    const mockPayRes = await creditMockCompletePost(
      createTestContext(
        new Request("https://test.example.com/api/credits/mock-complete", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({ orderCode: bundleOrderCode, status: "PAID" }),
        }),
      ),
    );
    expect(mockPayRes.status).toBe(200);

    // 1. Draft activation with plan-6m (creditCost = 1)
    const inv = await createDraftInvitation(client.cookie, "mitra-client-2027");
    const redeemRes = await creditRedeemPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/redeem", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            invitationId: inv.id,
            planId: "plan-6m",
          }),
        }),
      ),
    );
    expect(redeemRes.status).toBe(200);
    const redeemBody = (await redeemRes.json()) as {
      data: {
        orderCode: string;
        invitationStatus: string;
        expiresAt: string;
        creditsUsed: number;
        remainingCredits: number;
      };
    };
    expect(redeemBody.data.invitationStatus).toBe("published");
    expect(redeemBody.data.creditsUsed).toBe(1);
    expect(redeemBody.data.remainingCredits).toBe(4);

    const [redeemedOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderCode, redeemBody.data.orderCode));
    expect(redeemedOrder?.amountIdr).toBe(0);
    expect(redeemedOrder?.creditsUsed).toBe(1);
    expect(redeemedOrder?.paymentGateway).toBe("credits");
    expect(redeemedOrder?.paymentMethod).toBe("CREDITS");
    expect(redeemedOrder?.orderType).toBe("activation");

    // 2. Renewal of published invitation with plan-12m (creditCost = 2)
    const renewRes = await creditRedeemPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/redeem", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            invitationId: inv.id,
            planId: "plan-12m",
          }),
        }),
      ),
    );
    expect(renewRes.status).toBe(200);
    const renewBody = (await renewRes.json()) as {
      data: {
        orderCode: string;
        expiresAt: string;
        creditsUsed: number;
        remainingCredits: number;
      };
    };
    expect(renewBody.data.creditsUsed).toBe(2);
    expect(renewBody.data.remainingCredits).toBe(2);
    expect(new Date(renewBody.data.expiresAt).getTime()).toBeGreaterThan(
      new Date(redeemBody.data.expiresAt).getTime(),
    );

    const [renewOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderCode, renewBody.data.orderCode));
    expect(renewOrder?.orderType).toBe("renewal");
    expect(renewOrder?.amountIdr).toBe(0);
    expect(renewOrder?.creditsUsed).toBe(2);

    // 3. Anti-double-counting revenue check on /api/admin/overview
    const overviewRes = await adminOverviewGet(
      createTestContext(
        new Request("https://test.example.com/api/admin/overview", {
          headers: { Cookie: admin.cookie },
        }),
      ),
    );
    expect(overviewRes.status).toBe(200);
    const overviewBody = (await overviewRes.json()) as {
      data: { overview: { totalRevenueIdr: number } };
    };
    expect(overviewBody.data.overview.totalRevenueIdr).toBe(275_000);

    // 4. Anti-IDOR guard: User B tries to redeem User A's invitation -> 404
    await adminUserCreditsPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${otherUser.user.id}/credits`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Cookie: admin.cookie,
            },
            body: JSON.stringify({ delta: 5, note: "Saldo untuk uji IDOR" }),
          },
        ),
        { id: otherUser.user.id },
      ),
    );
    const idorRes = await creditRedeemPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/redeem", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: otherUser.cookie,
          },
          body: JSON.stringify({
            invitationId: inv.id,
            planId: "plan-6m",
          }),
        }),
      ),
    );
    expect(idorRes.status).toBe(404);
    const [otherUserRow] = await db
      .select()
      .from(users)
      .where(eq(users.id, otherUser.user.id));
    expect(otherUserRow?.creditBalance).toBe(5);

    // 5. Insufficient credits guard -> 400 INSUFFICIENT_CREDITS
    const zeroUser = await registerAndVerifyTestUser({
      email: "zero-credit@example.com",
      name: "Zero User",
    });
    const zeroInv = await createDraftInvitation(
      zeroUser.cookie,
      "zero-credit-2027",
    );
    const insufficientRes = await creditRedeemPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/redeem", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: zeroUser.cookie,
          },
          body: JSON.stringify({
            invitationId: zeroInv.id,
            planId: "plan-6m",
          }),
        }),
      ),
    );
    expect(insufficientRes.status).toBe(400);
    const insufficientBody = (await insufficientRes.json()) as {
      error: { code: string };
    };
    expect(insufficientBody.error.code).toBe("INSUFFICIENT_CREDITS");
    const [stillDraftInv] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, zeroInv.id));
    expect(stillDraftInv?.status).toBe("draft");

    // 6. Plan with creditCost = null -> 400 PLAN_NOT_REDEEMABLE_WITH_CREDITS
    await adminPlanPatch(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans/plan-6m", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Cookie: admin.cookie,
          },
          body: JSON.stringify({ creditCost: null }),
        }),
        { id: "plan-6m" },
      ),
    );
    const nullCostRes = await creditRedeemPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/redeem", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            invitationId: inv.id,
            planId: "plan-6m",
          }),
        }),
      ),
    );
    expect(nullCostRes.status).toBe(400);
    const nullCostBody = (await nullCostRes.json()) as {
      error: { code: string };
    };
    expect(nullCostBody.error.code).toBe("PLAN_NOT_REDEEMABLE_WITH_CREDITS");

    // 7. Archived invitation guard -> 400 INVITATION_ARCHIVED
    await db
      .update(invitations)
      .set({ status: "archived" })
      .where(eq(invitations.id, inv.id));
    const archivedRes = await creditRedeemPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/redeem", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            invitationId: inv.id,
            planId: "plan-12m",
          }),
        }),
      ),
    );
    expect(archivedRes.status).toBe(400);
    const archivedBody = (await archivedRes.json()) as {
      error: { code: string };
    };
    expect(archivedBody.error.code).toBe("INVITATION_ARCHIVED");

    // 8. Dashboard SSR + /api/credits/me leak-free check
    const container = await AstroContainer.create();
    container.addServerRenderer({
      name: "@astrojs/react",
      renderer: reactRenderer,
    });
    const dashboardHtml = await container.renderToString(DashboardPage, {
      request: new Request("https://test.example.com/dashboard", {
        headers: { Cookie: client.cookie },
      }),
      locals: {
        user: {
          ...client.user,
          role: "client",
          authProvider: "email_password",
        },
      } as unknown as App.Locals,
    });
    expect(dashboardHtml).toContain("SALDO KREDIT MITRA");
    expect(dashboardHtml).toContain("2 Kredit");
    expect(dashboardHtml).not.toMatch(
      /\b(Cloudflare|Workers|D1|R2|Tripay|Fintar|Turnstile|WebP|Vogue)\b/i,
    );
  });

  it("unlocks self-service co-branding upon paid bundle purchase, enforces XSS/URL/privilege guards, renders on /u/[slug], and respects admin revocation", async () => {
    const db = createDb(env.DB);
    const { admin, client } = await createAdminAndClientCookies();

    // 1. Unauthenticated /api/dashboard/partner-branding -> 401 in middleware
    const unauthMw = await authMiddlewareHandler(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/partner-branding", {
          method: "PATCH",
        }),
      ),
      async () => new Response("should not reach", { status: 200 }),
    );
    expect(unauthMw).toBeInstanceOf(Response);
    expect((unauthMw as Response).status).toBe(401);

    // 2. Client who has NOT purchased bundle is rejected with 403 COBRANDING_LOCKED
    const lockedRes = await partnerBrandingPatch(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/partner-branding", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            partnerName: "Studio Belum Beli",
            partnerUrl: "https://studio.example.com",
          }),
        }),
      ),
    );
    expect(lockedRes.status).toBe(403);
    const lockedBody = (await lockedRes.json()) as {
      error: { code: string };
    };
    expect(lockedBody.error.code).toBe("COBRANDING_LOCKED");

    // Verify locked UI banner on /dashboard before bundle purchase
    const container = await AstroContainer.create();
    container.addServerRenderer({
      name: "@astrojs/react",
      renderer: reactRenderer,
    });
    const lockedDashboardHtml = await container.renderToString(DashboardPage, {
      request: new Request("https://test.example.com/dashboard", {
        headers: { Cookie: client.cookie },
      }),
      locals: {
        user: {
          ...client.user,
          role: "client",
          authProvider: "email_password",
        },
      } as unknown as App.Locals,
    });
    expect(lockedDashboardHtml).toContain("CO-BRANDING MITRA (TERKUNCI)");

    // 3. Client completes credit bundle purchase -> can_self_cobrand automatically becomes 1
    const checkoutRes = await creditCheckoutPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/checkout", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            bundleId: "wo-5-credits",
            method: "QRIS",
          }),
        }),
      ),
    );
    expect(checkoutRes.status).toBe(201);
    const { orderCode } = (
      (await checkoutRes.json()) as { data: { orderCode: string } }
    ).data;

    const completeRes = await creditMockCompletePost(
      createTestContext(
        new Request("https://test.example.com/api/credits/mock-complete", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({ orderCode, status: "PAID" }),
        }),
      ),
    );
    expect(completeRes.status).toBe(200);

    const [unlockedDbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, client.user.id));
    expect(unlockedDbUser?.canSelfCobrand).toBe(1);

    // 4. Reject unsafe partnerUrl schemes (javascript:, data:, http://) with 400
    for (const unsafeUrl of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "http://instagram.com/unsafe",
    ]) {
      const badUrlRes = await partnerBrandingPatch(
        createTestContext(
          new Request("https://test.example.com/api/dashboard/partner-branding", {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Cookie: client.cookie,
            },
            body: JSON.stringify({
              partnerName: "Studio Aman",
              partnerUrl: unsafeUrl,
            }),
          }),
        ),
      );
      expect(badUrlRes.status).toBe(400);
    }

    // 5. Valid self-service co-branding update with potential XSS text + HTTPS URL succeeds and strips privilege escalation fields
    const partnerBrandWithHtml = 'Studio <script>alert("xss")</script> Elegan';
    const savePartnerRes = await partnerBrandingPatch(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/partner-branding", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            partnerName: partnerBrandWithHtml,
            partnerUrl: "https://studio-elegan.example.com",
            role: "admin",
            creditBalance: 9999,
          }),
        }),
      ),
    );
    expect(savePartnerRes.status).toBe(200);
    const savePartnerBody = (await savePartnerRes.json()) as {
      data: {
        partnerName: string | null;
        partnerUrl: string | null;
        canSelfCobrand: boolean;
      };
    };
    expect(savePartnerBody.data.partnerName).toBe(partnerBrandWithHtml);
    expect(savePartnerBody.data.partnerUrl).toBe(
      "https://studio-elegan.example.com",
    );
    expect(savePartnerBody.data.canSelfCobrand).toBe(true);

    // Verify anti-privilege-escalation: role & creditBalance untouched
    const [afterSaveUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, client.user.id));
    expect(afterSaveUser?.role).toBe("client");
    expect(afterSaveUser?.creditBalance).toBe(5);

    // 6. Activate an invitation with credit and verify public /u/[slug] renders escaped co-branding footer
    const inv = await createDraftInvitation(
      client.cookie,
      "mitra-cobrand-2027",
    );
    const redeemRes = await creditRedeemPost(
      createTestContext(
        new Request("https://test.example.com/api/credits/redeem", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            invitationId: inv.id,
            planId: "plan-6m",
          }),
        }),
      ),
    );
    expect(redeemRes.status).toBe(200);

    const publicHtml = await container.renderToString(PublicInvitationPage, {
      params: { slug: inv.slug },
      request: new Request(`https://test.example.com/u/${inv.slug}`),
      locals: { user: null } as unknown as App.Locals,
    });
    expect(publicHtml).toContain("Dipersembahkan oleh");
    expect(publicHtml).toContain("Powered by");
    expect(publicHtml).toContain("https://studio-elegan.example.com");
    expect(publicHtml).not.toContain('<script>alert("xss")</script>');
    expect(publicHtml).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");

    // 7. Admin revokes canSelfCobrand -> client is blocked with 403 again
    const revokeRes = await adminUserPartnerPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${client.user.id}/partner`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Cookie: admin.cookie,
            },
            body: JSON.stringify({
              canSelfCobrand: false,
            }),
          },
        ),
        { id: client.user.id },
      ),
    );
    expect(revokeRes.status).toBe(200);
    const revokeBody = (await revokeRes.json()) as {
      data: { user: { canSelfCobrand: boolean } };
    };
    expect(revokeBody.data.user.canSelfCobrand).toBe(false);

    const retryLockedRes = await partnerBrandingPatch(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/partner-branding", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Cookie: client.cookie,
          },
          body: JSON.stringify({
            partnerName: "Coba Lagi Setelah Dicabut",
            partnerUrl: null,
          }),
        }),
      ),
    );
    expect(retryLockedRes.status).toBe(403);
    const retryLockedBody = (await retryLockedRes.json()) as {
      error: { code: string };
    };
    expect(retryLockedBody.error.code).toBe("COBRANDING_LOCKED");
  });
});

import { experimental_AstroContainer as AstroContainer } from "astro/container";
import reactRenderer from "@astrojs/react/server.js";
import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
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
import { SEED_PLANS, SEED_TEMPLATES } from "@/db/seed-data";
import AdminPage from "@/pages/admin/index.astro";
import { GET as adminInvitationsGet } from "@/pages/api/admin/invitations/index";
import { PATCH as adminInvitationOverridePatch } from "@/pages/api/admin/invitations/[id]/override";
import { GET as adminOrdersGet } from "@/pages/api/admin/orders/index";
import { GET as adminOverviewGet } from "@/pages/api/admin/overview";
import {
  GET as adminPlansGet,
  POST as adminPlansPost,
} from "@/pages/api/admin/plans/index";
import {
  DELETE as adminPlanDelete,
  PATCH as adminPlanPatch,
} from "@/pages/api/admin/plans/[id]";
import {
  GET as adminPromosGet,
  POST as adminPromosPost,
} from "@/pages/api/admin/promos/index";
import {
  DELETE as adminPromoDelete,
  PATCH as adminPromoPatch,
} from "@/pages/api/admin/promos/[id]";
import { GET as adminTemplatesGet } from "@/pages/api/admin/templates/index";
import { PATCH as adminTemplatePatch } from "@/pages/api/admin/templates/[id]";
import { GET as adminUsersGet } from "@/pages/api/admin/users/index";
import { PATCH as adminUserPartnerPatch } from "@/pages/api/admin/users/[id]/partner";
import { GET as publicPlansGet } from "@/pages/api/public/plans";
import { GET as publicTemplatesGet } from "@/pages/api/public/templates";
import { authMiddlewareHandler } from "@/services/auth/middleware";
import { clearMockEmailOutbox } from "@/services/email/mock.provider";
import { TEMPLATE_REGISTRY } from "@/templates/registry";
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

async function loginViaRegister(params: {
  email: string;
  name?: string;
  extraVerifyBody?: Record<string, unknown>;
}): Promise<{ cookie: string; user: { id: string; email: string; role: string } }> {
  const { cookie, user } = await registerAndVerifyTestUser({
    email: params.email,
    name: params.name,
    extraRegisterBody: params.extraVerifyBody,
    extraVerifyBody: params.extraVerifyBody,
  });

  return { cookie, user };
}

async function restoreBaselineReferenceData() {
  await env.DB.prepare(
    "DELETE FROM plans WHERE id NOT IN ('plan-6m', 'plan-12m')",
  ).run();

  for (const plan of SEED_PLANS) {
    await env.DB.prepare(
      `INSERT INTO plans (id, name, price_idr, original_price_idr, promo_label, duration_months, max_photos, allow_custom_music, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         price_idr = excluded.price_idr,
         original_price_idr = excluded.original_price_idr,
         promo_label = excluded.promo_label,
         duration_months = excluded.duration_months,
         max_photos = excluded.max_photos,
         allow_custom_music = excluded.allow_custom_music,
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
        plan.isActive,
      )
      .run();
  }

  for (const tpl of SEED_TEMPLATES) {
    await env.DB.prepare(
      `INSERT INTO templates (id, name, category, description, thumbnail_url, is_active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         category = excluded.category,
         description = excluded.description,
         thumbnail_url = excluded.thumbnail_url,
         is_active = excluded.is_active,
         sort_order = excluded.sort_order`,
    )
      .bind(
        tpl.id,
        tpl.name,
        tpl.category,
        tpl.description,
        tpl.thumbnailUrl,
        tpl.isActive,
        tpl.sortOrder,
        tpl.createdAt,
      )
      .run();
  }
}

describe("Admin Panel Authorization, Operational APIs & Anti-Privilege-Escalation", () => {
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
    await restoreBaselineReferenceData();
  });

  afterAll(async () => {
    await restoreBaselineReferenceData();
  });

  it("rejects unauthenticated requests to /api/admin/* and /admin with 401 (or redirect for HTML browser)", async () => {
    const nextOk = async () => new Response("allowed", { status: 200 });

    const apiPaths = [
      "/api/admin/overview",
      "/api/admin/plans",
      "/api/admin/plans/plan-6m",
      "/api/admin/promos",
      "/api/admin/promos/promo-1",
      "/api/admin/templates",
      "/api/admin/templates/the-wedding-times",
      "/api/admin/invitations",
      "/api/admin/invitations/inv-1/override",
      "/api/admin/orders",
      "/api/admin/users",
      "/api/admin/users/user-1/partner",
    ];

    for (const path of apiPaths) {
      const mwRes = (await authMiddlewareHandler(
        createTestContext(new Request(`https://test.example.com${path}`)),
        nextOk,
      )) as Response;
      expect(mwRes.status).toBe(401);
    }

    // Direct handler calls without cookie also return 401
    expect(
      (
        await adminOverviewGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/overview"),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminPlansGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/plans"),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminPlansPost(
          createTestContext(
            new Request("https://test.example.com/api/admin/plans", {
              method: "POST",
              body: JSON.stringify({ id: "plan-3m" }),
            }),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminPlanDelete(
          createTestContext(
            new Request("https://test.example.com/api/admin/plans/plan-3m", {
              method: "DELETE",
            }),
            { id: "plan-3m" },
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminPlanPatch(
          createTestContext(
            new Request("https://test.example.com/api/admin/plans/plan-6m", {
              method: "PATCH",
              body: JSON.stringify({ priceIdr: 120000 }),
            }),
            { id: "plan-6m" },
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminTemplatesGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/templates"),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminTemplatePatch(
          createTestContext(
            new Request(
              "https://test.example.com/api/admin/templates/the-wedding-times",
              {
                method: "PATCH",
                body: JSON.stringify({ isActive: false }),
              },
            ),
            { id: "the-wedding-times" },
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminInvitationsGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/invitations"),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminInvitationOverridePatch(
          createTestContext(
            new Request(
              "https://test.example.com/api/admin/invitations/inv-1/override",
              {
                method: "PATCH",
                body: JSON.stringify({ status: "published" }),
              },
            ),
            { id: "inv-1" },
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminOrdersGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/orders"),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminPromosGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/promos"),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminPromosPost(
          createTestContext(
            new Request("https://test.example.com/api/admin/promos", {
              method: "POST",
              body: JSON.stringify({ code: "TEST10" }),
            }),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminPromoPatch(
          createTestContext(
            new Request("https://test.example.com/api/admin/promos/promo-1", {
              method: "PATCH",
              body: JSON.stringify({ isActive: false }),
            }),
            { id: "promo-1" },
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminPromoDelete(
          createTestContext(
            new Request("https://test.example.com/api/admin/promos/promo-1", {
              method: "DELETE",
            }),
            { id: "promo-1" },
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminUsersGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/users"),
          ),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminUserPartnerPatch(
          createTestContext(
            new Request("https://test.example.com/api/admin/users/user-1/partner", {
              method: "PATCH",
              body: JSON.stringify({ partnerName: "Test Studio" }),
            }),
            { id: "user-1" },
          ),
        )
      ).status,
    ).toBe(401);

    // Unauthenticated /admin page via middleware
    const nonHtmlAdminRes = (await authMiddlewareHandler(
      createTestContext(new Request("https://test.example.com/admin")),
      nextOk,
    )) as Response;
    expect(nonHtmlAdminRes.status).toBe(401);

    const browserAdminRes = (await authMiddlewareHandler(
      createTestContext(
        new Request("https://test.example.com/admin", {
          headers: { Accept: "text/html" },
        }),
      ),
      nextOk,
    )) as Response;
    expect(browserAdminRes.status).toBe(302);
    expect(browserAdminRes.headers.get("Location")).toBe(
      "/login?redirect=%2Fadmin",
    );
  });

  it("rejects client-role users with 403 on /api/admin/* and /admin, and ignores role injection in auth register", async () => {
    // Attempt privilege escalation via role: 'admin' and partner fields in register
    const { cookie: clientCookie, user } = await loginViaRegister({
      email: "attacker-client@example.com",
      name: "Attacker Client",
      extraVerifyBody: {
        role: "admin",
        partnerName: "Hijack Studio",
        partnerUrl: "https://hijack.example.com",
      },
    });

    expect(user.role).toBe("client");

    const db = createDb(env.DB);
    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    expect(dbUser?.role).toBe("client");
    expect(dbUser?.partnerName).toBeNull();
    expect(dbUser?.partnerUrl).toBeNull();

    // Middleware must return 403 for client role on /api/admin/* and /admin
    const nextOk = async () => new Response("allowed", { status: 200 });
    const mwApiRes = (await authMiddlewareHandler(
      createTestContext(
        new Request("https://test.example.com/api/admin/overview", {
          headers: { Cookie: clientCookie },
        }),
      ),
      nextOk,
    )) as Response;
    expect(mwApiRes.status).toBe(403);

    const mwPageRes = (await authMiddlewareHandler(
      createTestContext(
        new Request("https://test.example.com/admin", {
          headers: { Cookie: clientCookie, Accept: "text/html" },
        }),
      ),
      nextOk,
    )) as Response;
    expect(mwPageRes.status).toBe(403);

    // Direct handler calls as client must return 403 across all admin endpoints
    expect(
      (
        await adminOverviewGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/overview", {
              headers: { Cookie: clientCookie },
            }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminPlansGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/plans", {
              headers: { Cookie: clientCookie },
            }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminPlansPost(
          createTestContext(
            new Request("https://test.example.com/api/admin/plans", {
              method: "POST",
              headers: {
                Cookie: clientCookie,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                id: "plan-3m",
                name: "Paket 3 Bulan",
                priceIdr: 59000,
                durationMonths: 3,
                maxPhotos: 10,
              }),
            }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminPlanDelete(
          createTestContext(
            new Request("https://test.example.com/api/admin/plans/plan-6m", {
              method: "DELETE",
              headers: { Cookie: clientCookie },
            }),
            { id: "plan-6m" },
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminPlanPatch(
          createTestContext(
            new Request("https://test.example.com/api/admin/plans/plan-6m", {
              method: "PATCH",
              headers: {
                Cookie: clientCookie,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ priceIdr: 50000 }),
            }),
            { id: "plan-6m" },
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminTemplatePatch(
          createTestContext(
            new Request(
              "https://test.example.com/api/admin/templates/the-wedding-times",
              {
                method: "PATCH",
                headers: {
                  Cookie: clientCookie,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({ isActive: false }),
              },
            ),
            { id: "the-wedding-times" },
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminInvitationsGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/invitations", {
              headers: { Cookie: clientCookie },
            }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminInvitationOverridePatch(
          createTestContext(
            new Request(
              "https://test.example.com/api/admin/invitations/inv-1/override",
              {
                method: "PATCH",
                headers: {
                  Cookie: clientCookie,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({ status: "published" }),
              },
            ),
            { id: "inv-1" },
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminOrdersGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/orders", {
              headers: { Cookie: clientCookie },
            }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminPromosGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/promos", {
              headers: { Cookie: clientCookie },
            }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminPromosPost(
          createTestContext(
            new Request("https://test.example.com/api/admin/promos", {
              method: "POST",
              headers: {
                Cookie: clientCookie,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                code: "HACK50",
                discountType: "percent",
                discountValue: 50,
              }),
            }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminPromoPatch(
          createTestContext(
            new Request("https://test.example.com/api/admin/promos/promo-1", {
              method: "PATCH",
              headers: {
                Cookie: clientCookie,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ isActive: false }),
            }),
            { id: "promo-1" },
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminPromoDelete(
          createTestContext(
            new Request("https://test.example.com/api/admin/promos/promo-1", {
              method: "DELETE",
              headers: { Cookie: clientCookie },
            }),
            { id: "promo-1" },
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminUsersGet(
          createTestContext(
            new Request("https://test.example.com/api/admin/users", {
              headers: { Cookie: clientCookie },
            }),
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await adminUserPartnerPatch(
          createTestContext(
            new Request("https://test.example.com/api/admin/users/user-1/partner", {
              method: "PATCH",
              headers: {
                Cookie: clientCookie,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                partnerName: "Hack Partner",
                partnerUrl: "https://hack.example.com",
              }),
            }),
            { id: "user-1" },
          ),
        )
      ).status,
    ).toBe(403);
  });

  it("allows admin to view overview, update plan price without altering historical order amount_idr, toggle templates, search invitations, override slug/status/expires_at, and inspect orders", async () => {
    const db = createDb(env.DB);

    // 1. Seed an admin account & a client customer with invitations & orders
    const adminLogin = await loginViaRegister({
      email: "ops-lead@example.com",
      name: "Ops Lead",
    });
    await db
      .update(users)
      .set({ role: "admin" })
      .where(eq(users.id, adminLogin.user.id));

    const clientLogin = await loginViaRegister({
      email: "rina.putri@example.com",
      name: "Rina Putri",
    });

    const now = "2026-12-09T03:00:00.000Z";
    const baseData = JSON.stringify(
      TEMPLATE_REGISTRY["the-wedding-times"].dummyData,
    );

    await db.insert(invitations).values([
      {
        id: "inv-admin-1",
        userId: clientLogin.user.id,
        templateId: "the-wedding-times",
        planId: "plan-6m",
        slug: "rina-dimas-2026",
        status: "published",
        dataJson: baseData,
        publishedAt: now,
        expiresAt: "2027-06-09T03:00:00.000Z",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "inv-admin-2",
        userId: clientLogin.user.id,
        templateId: "boarding-pass",
        planId: null,
        slug: "rina-draft-cadangan",
        status: "draft",
        dataJson: baseData,
        publishedAt: null,
        expiresAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await db.insert(orders).values([
      {
        id: "ord-admin-1",
        orderCode: "INV-20261209-AAAA",
        userId: clientLogin.user.id,
        invitationId: "inv-admin-1",
        planId: "plan-6m",
        orderType: "activation",
        amountIdr: 99000,
        paymentGateway: "tripay",
        paymentMethod: "QRIS",
        status: "paid",
        gatewayRef: "T202612090001",
        checkoutUrl: "https://tripay.co.id/checkout/T202612090001",
        paidAt: now,
        rawWebhookJson: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "ord-admin-2",
        orderCode: "INV-20261209-BBBB",
        userId: clientLogin.user.id,
        invitationId: "inv-admin-2",
        planId: "plan-12m",
        orderType: "activation",
        amountIdr: 149000,
        paymentGateway: "tripay",
        paymentMethod: "BRIVA",
        status: "pending",
        gatewayRef: "T202612090002",
        checkoutUrl: "https://tripay.co.id/checkout/T202612090002",
        paidAt: null,
        rawWebhookJson: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    // 2. GET /api/admin/overview
    const overviewRes = await adminOverviewGet(
      createTestContext(
        new Request("https://test.example.com/api/admin/overview", {
          headers: { Cookie: adminLogin.cookie },
        }),
      ),
    );
    expect(overviewRes.status).toBe(200);
    const overviewBody = (await overviewRes.json()) as {
      ok: boolean;
      data: {
        overview: {
          totalUsers: number;
          invitations: {
            total: number;
            draft: number;
            published: number;
            expired: number;
            archived: number;
          };
          orders: { total: number; paid: number; pending: number };
          totalPaidOrders: number;
          totalRevenueIdr: number;
        };
      };
    };
    expect(overviewBody.ok).toBe(true);
    expect(overviewBody.data.overview.totalUsers).toBe(2);
    expect(overviewBody.data.overview.invitations.total).toBe(2);
    expect(overviewBody.data.overview.invitations.published).toBe(1);
    expect(overviewBody.data.overview.invitations.draft).toBe(1);
    expect(overviewBody.data.overview.totalPaidOrders).toBe(1);
    expect(overviewBody.data.overview.totalRevenueIdr).toBe(99000);

    // 3. PATCH /api/admin/plans/:id validates Zod and updates plan without changing old order amount_idr
    const invalidPlanRes = await adminPlanPatch(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans/plan-6m", {
          method: "PATCH",
          headers: {
            Cookie: adminLogin.cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ priceIdr: -5000 }),
        }),
        { id: "plan-6m" },
      ),
    );
    expect(invalidPlanRes.status).toBe(400);

    // Rejects originalPriceIdr <= priceIdr
    const badStrikePlanRes = await adminPlanPatch(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans/plan-6m", {
          method: "PATCH",
          headers: {
            Cookie: adminLogin.cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            priceIdr: 129000,
            originalPriceIdr: 120000,
          }),
        }),
        { id: "plan-6m" },
      ),
    );
    expect(badStrikePlanRes.status).toBe(400);

    const updatePlanRes = await adminPlanPatch(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans/plan-6m", {
          method: "PATCH",
          headers: {
            Cookie: adminLogin.cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            price_idr: 129000,
            original_price_idr: 199000,
            promo_label: "PROMO LAUNCHING",
            max_photos: 15,
            allow_custom_music: true,
          }),
        }),
        { id: "plan-6m" },
      ),
    );
    expect(updatePlanRes.status).toBe(200);
    const updatedPlanBody = (await updatePlanRes.json()) as {
      ok: boolean;
      data: {
        plan: {
          id: string;
          priceIdr: number;
          originalPriceIdr: number | null;
          promoLabel: string | null;
          maxPhotos: number;
          allowCustomMusic: boolean;
        };
      };
    };
    expect(updatedPlanBody.data.plan.priceIdr).toBe(129000);
    expect(updatedPlanBody.data.plan.originalPriceIdr).toBe(199000);
    expect(updatedPlanBody.data.plan.promoLabel).toBe("PROMO LAUNCHING");
    expect(updatedPlanBody.data.plan.maxPhotos).toBe(15);
    expect(updatedPlanBody.data.plan.allowCustomMusic).toBe(true);

    // Verify public plans reflects new price, originalPriceIdr & promoLabel, while historical order keeps 99000
    const pubPlansRes = await publicPlansGet(
      createTestContext(
        new Request("https://test.example.com/api/public/plans"),
      ),
    );
    const pubPlansBody = (await pubPlansRes.json()) as {
      data: {
        plans: Array<{
          id: string;
          priceIdr: number;
          originalPriceIdr: number | null;
          promoLabel: string | null;
        }>;
      };
    };
    const updatedPublic6m = pubPlansBody.data.plans.find(
      (p) => p.id === "plan-6m",
    );
    expect(updatedPublic6m?.priceIdr).toBe(129000);
    expect(updatedPublic6m?.originalPriceIdr).toBe(199000);
    expect(updatedPublic6m?.promoLabel).toBe("PROMO LAUNCHING");

    const [historicalOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, "ord-admin-1"))
      .limit(1);
    expect(historicalOrder?.amountIdr).toBe(99000);

    // 4. PATCH /api/admin/templates/:id toggles is_active & sort_order and reflects in /api/public/templates
    const toggleTplRes = await adminTemplatePatch(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/templates/boarding-pass",
          {
            method: "PATCH",
            headers: {
              Cookie: adminLogin.cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ is_active: false, sort_order: 99 }),
          },
        ),
        { id: "boarding-pass" },
      ),
    );
    expect(toggleTplRes.status).toBe(200);

    const pubTplRes = await publicTemplatesGet(
      createTestContext(
        new Request("https://test.example.com/api/public/templates"),
      ),
    );
    const pubTplBody = (await pubTplRes.json()) as {
      data: { templates: Array<{ id: string }> };
    };
    expect(pubTplBody.data.templates.map((t) => t.id)).not.toContain(
      "boarding-pass",
    );

    // 5. GET /api/admin/invitations?q=... searches by owner email and slug
    const byEmailRes = await adminInvitationsGet(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/invitations?q=rina.putri@example.com",
          { headers: { Cookie: adminLogin.cookie } },
        ),
      ),
    );
    expect(byEmailRes.status).toBe(200);
    const byEmailBody = (await byEmailRes.json()) as {
      data: { invitations: Array<{ id: string; slug: string }> };
    };
    expect(byEmailBody.data.invitations).toHaveLength(2);

    const bySlugRes = await adminInvitationsGet(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/invitations?q=draft-cadangan",
          { headers: { Cookie: adminLogin.cookie } },
        ),
      ),
    );
    expect(bySlugRes.status).toBe(200);
    const bySlugBody = (await bySlugRes.json()) as {
      data: { invitations: Array<{ id: string; slug: string }> };
    };
    expect(bySlugBody.data.invitations.map((i) => i.id)).toEqual([
      "inv-admin-2",
    ]);

    // 6. PATCH /api/admin/invitations/:id/override updates slug, status, expires_at
    const badSlugOverride = await adminInvitationOverridePatch(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/invitations/inv-admin-2/override",
          {
            method: "PATCH",
            headers: {
              Cookie: adminLogin.cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ slug: "admin" }), // reserved slug
          },
        ),
        { id: "inv-admin-2" },
      ),
    );
    expect(badSlugOverride.status).toBe(400);

    const overrideRes = await adminInvitationOverridePatch(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/invitations/inv-admin-2/override",
          {
            method: "PATCH",
            headers: {
              Cookie: adminLogin.cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              slug: "rina-dimas-vip",
              status: "published",
              expires_at: "2028-01-15T12:00:00.000Z",
            }),
          },
        ),
        { id: "inv-admin-2" },
      ),
    );
    expect(overrideRes.status).toBe(200);
    const overrideBody = (await overrideRes.json()) as {
      data: {
        invitation: {
          id: string;
          slug: string;
          status: string;
          publishedAt: string | null;
          expiresAt: string | null;
        };
      };
    };
    expect(overrideBody.data.invitation.slug).toBe("rina-dimas-vip");
    expect(overrideBody.data.invitation.status).toBe("published");
    expect(overrideBody.data.invitation.publishedAt).toBeTruthy();
    expect(overrideBody.data.invitation.expiresAt).toBe(
      "2028-01-15T12:00:00.000Z",
    );

    // 7. GET /api/admin/orders?status=... filters orders & exposes gateway_ref
    const paidOrdersRes = await adminOrdersGet(
      createTestContext(
        new Request("https://test.example.com/api/admin/orders?status=paid", {
          headers: { Cookie: adminLogin.cookie },
        }),
      ),
    );
    expect(paidOrdersRes.status).toBe(200);
    const paidOrdersBody = (await paidOrdersRes.json()) as {
      data: {
        orders: Array<{
          orderCode: string;
          status: string;
          gatewayRef: string | null;
          amountIdr: number;
        }>;
      };
    };
    expect(paidOrdersBody.data.orders).toHaveLength(1);
    expect(paidOrdersBody.data.orders[0]?.orderCode).toBe("INV-20261209-AAAA");
    expect(paidOrdersBody.data.orders[0]?.gatewayRef).toBe("T202612090001");

    // 8. SSR /admin page renders for admin role and blocks client role
    const container = await AstroContainer.create();
    container.addServerRenderer({
      name: "@astrojs/react",
      renderer: reactRenderer,
    });
    container.addClientRenderer({
      name: "@astrojs/react",
      entrypoint: "@astrojs/react/client.js",
    });
    const adminPageRes = await container.renderToResponse(AdminPage, {
      request: new Request("https://test.example.com/admin"),
      locals: {
        user: {
          id: adminLogin.user.id,
          email: adminLogin.user.email,
          name: "Ops Lead",
          role: "admin",
          authProvider: "email_password",
        },
      } as App.Locals,
    });
    expect(adminPageRes.status).toBe(200);
    const adminHtml = await adminPageRes.text();
    expect(adminHtml).toContain("Panel Operasional");
    expect(adminHtml).toContain("max-w-[1800px]");

    const clientPageRes = await container.renderToResponse(AdminPage, {
      request: new Request("https://test.example.com/admin"),
      locals: {
        user: {
          id: clientLogin.user.id,
          email: clientLogin.user.email,
          name: "Rina Putri",
          role: "client",
          authProvider: "email_password",
        },
      } as App.Locals,
    });
    expect(clientPageRes.status).toBe(403);
  });

  it("allows admin to CRUD promo_codes (create, duplicate 409, list, update, delete) without affecting historical orders", async () => {
    const db = createDb(env.DB);
    const adminLogin = await loginViaRegister({
      email: "promo-admin@example.com",
      name: "Promo Admin",
    });
    await db
      .update(users)
      .set({ role: "admin" })
      .where(eq(users.id, adminLogin.user.id));

    // Create voucher (auto-uppercases code)
    const createRes = await adminPromosPost(
      createTestContext(
        new Request("https://test.example.com/api/admin/promos", {
          method: "POST",
          headers: {
            Cookie: adminLogin.cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            code: " launch30 ",
            description: "Diskon Launching",
            discountType: "percent",
            discountValue: 30,
            maxDiscountIdr: 40000,
            minOrderIdr: 50000,
            maxUses: 100,
            isActive: true,
          }),
        }),
      ),
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      data: { promo: { id: string; code: string; discountValue: number } };
    };
    expect(createdBody.data.promo.code).toBe("LAUNCH30");
    const promoId = createdBody.data.promo.id;

    // Duplicate code -> 409
    const dupRes = await adminPromosPost(
      createTestContext(
        new Request("https://test.example.com/api/admin/promos", {
          method: "POST",
          headers: {
            Cookie: adminLogin.cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            code: "LAUNCH30",
            discountType: "fixed",
            discountValue: 10000,
          }),
        }),
      ),
    );
    expect(dupRes.status).toBe(409);

    // List promos
    const listRes = await adminPromosGet(
      createTestContext(
        new Request("https://test.example.com/api/admin/promos", {
          headers: { Cookie: adminLogin.cookie },
        }),
      ),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: { promos: Array<{ id: string; code: string; isActive: boolean }> };
    };
    expect(listBody.data.promos.map((p) => p.code)).toEqual(["LAUNCH30"]);

    // Update promo
    const patchRes = await adminPromoPatch(
      createTestContext(
        new Request(`https://test.example.com/api/admin/promos/${promoId}`, {
          method: "PATCH",
          headers: {
            Cookie: adminLogin.cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            maxUses: 200,
            isActive: false,
          }),
        }),
        { id: promoId },
      ),
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      data: { promo: { maxUses: number | null; isActive: boolean } };
    };
    expect(patchBody.data.promo.maxUses).toBe(200);
    expect(patchBody.data.promo.isActive).toBe(false);

    // Delete promo
    const deleteRes = await adminPromoDelete(
      createTestContext(
        new Request(`https://test.example.com/api/admin/promos/${promoId}`, {
          method: "DELETE",
          headers: { Cookie: adminLogin.cookie },
        }),
        { id: promoId },
      ),
    );
    expect(deleteRes.status).toBe(200);

    const remainingPromos = await db.select().from(promoCodes);
    expect(remainingPromos).toHaveLength(0);
  });

  it("allows admin to create a new plan, lists paidOrderCount/isMostPopular, deletes unused plan, and blocks deleting plans referenced by orders or invitations with 409 PLAN_IN_USE", async () => {
    const db = createDb(env.DB);
    const adminLogin = await loginViaRegister({
      email: "plan-admin@example.com",
      name: "Plan Admin",
    });
    await db
      .update(users)
      .set({ role: "admin" })
      .where(eq(users.id, adminLogin.user.id));

    const clientLogin = await loginViaRegister({
      email: "plan-buyer@example.com",
      name: "Plan Buyer",
    });

    // Create 3rd plan: plan-3m
    const createRes = await adminPlansPost(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans", {
          method: "POST",
          headers: {
            Cookie: adminLogin.cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id: "plan-3m",
            name: "Paket Hemat 3 Bulan",
            priceIdr: 59000,
            originalPriceIdr: 79000,
            promoLabel: "HEMAT",
            durationMonths: 3,
            maxPhotos: 8,
            allowCustomMusic: false,
            isActive: true,
          }),
        }),
      ),
    );
    expect(createRes.status).toBe(201);
    const createBody = (await createRes.json()) as {
      data: { plan: { id: string; priceIdr: number; paidOrderCount: number } };
    };
    expect(createBody.data.plan.id).toBe("plan-3m");
    expect(createBody.data.plan.priceIdr).toBe(59000);
    expect(createBody.data.plan.paidOrderCount).toBe(0);

    // Duplicate plan ID -> 409 PLAN_ALREADY_EXISTS
    const dupPlanRes = await adminPlansPost(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans", {
          method: "POST",
          headers: {
            Cookie: adminLogin.cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id: "plan-3m",
            name: "Duplikat",
            priceIdr: 59000,
            durationMonths: 3,
            maxPhotos: 8,
          }),
        }),
      ),
    );
    expect(dupPlanRes.status).toBe(409);

    // Seed an invitation & paid order on plan-6m so plan-6m becomes most popular & in use
    const now = new Date().toISOString();
    await db.insert(invitations).values({
      id: "inv-plan-use-1",
      userId: clientLogin.user.id,
      templateId: "the-wedding-times",
      planId: "plan-6m",
      slug: "plan-use-slug",
      status: "published",
      dataJson: JSON.stringify(TEMPLATE_REGISTRY["the-wedding-times"].dummyData),
      publishedAt: now,
      expiresAt: "2027-12-01T00:00:00.000Z",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(orders).values({
      id: "ord-plan-use-1",
      orderCode: "INV-20261211-PLAN1",
      userId: clientLogin.user.id,
      invitationId: "inv-plan-use-1",
      planId: "plan-6m",
      orderType: "activation",
      amountIdr: 99000,
      promoCode: null,
      discountIdr: 0,
      paymentGateway: "mock",
      paymentMethod: "QRIS",
      status: "paid",
      gatewayRef: "MOCK-1",
      checkoutUrl: null,
      paidAt: now,
      rawWebhookJson: null,
      createdAt: now,
      updatedAt: now,
    });

    // GET /api/admin/plans includes paidOrderCount & isMostPopular sorted by priceIdr ASC
    const adminPlansRes = await adminPlansGet(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans", {
          headers: { Cookie: adminLogin.cookie },
        }),
      ),
    );
    expect(adminPlansRes.status).toBe(200);
    const adminPlansBody = (await adminPlansRes.json()) as {
      data: {
        plans: Array<{
          id: string;
          paidOrderCount: number;
          isMostPopular: boolean;
        }>;
      };
    };
    expect(adminPlansBody.data.plans.map((p) => p.id)).toEqual([
      "plan-3m",
      "plan-6m",
      "plan-12m",
    ]);
    expect(
      adminPlansBody.data.plans.find((p) => p.id === "plan-6m"),
    ).toMatchObject({
      paidOrderCount: 1,
      isMostPopular: true,
    });

    // Public plans reflects the 3rd plan and dynamic popularity
    const pubRes = await publicPlansGet(
      createTestContext(
        new Request("https://test.example.com/api/public/plans"),
      ),
    );
    expect(pubRes.status).toBe(200);
    const pubBody = (await pubRes.json()) as {
      data: { plans: Array<{ id: string; isMostPopular: boolean }> };
    };
    expect(pubBody.data.plans.map((p) => p.id)).toEqual([
      "plan-3m",
      "plan-6m",
      "plan-12m",
    ]);
    expect(
      pubBody.data.plans.find((p) => p.id === "plan-6m")?.isMostPopular,
    ).toBe(true);
    expect(
      pubBody.data.plans.find((p) => p.id === "plan-12m")?.isMostPopular,
    ).toBe(false);

    // Deleting used plan-6m MUST fail with 409 PLAN_IN_USE
    const deleteUsedRes = await adminPlanDelete(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans/plan-6m", {
          method: "DELETE",
          headers: { Cookie: adminLogin.cookie },
        }),
        { id: "plan-6m" },
      ),
    );
    expect(deleteUsedRes.status).toBe(409);
    const deleteUsedBody = (await deleteUsedRes.json()) as {
      error: { code: string };
    };
    expect(deleteUsedBody.error.code).toBe("PLAN_IN_USE");

    // Deleting unused plan-3m succeeds with 200
    const deleteUnusedRes = await adminPlanDelete(
      createTestContext(
        new Request("https://test.example.com/api/admin/plans/plan-3m", {
          method: "DELETE",
          headers: { Cookie: adminLogin.cookie },
        }),
        { id: "plan-3m" },
      ),
    );
    expect(deleteUnusedRes.status).toBe(200);
  });

  it("allows admin to search users and configure or disable partner co-branding while rejecting unsafe URLs", async () => {
    const db = createDb(env.DB);
    const adminLogin = await loginViaRegister({
      email: "partner-admin@example.com",
      name: "Partner Admin",
    });
    await db
      .update(users)
      .set({ role: "admin" })
      .where(eq(users.id, adminLogin.user.id));

    const partnerLogin = await loginViaRegister({
      email: "rina.studio@example.com",
      name: "Rina Studio Account",
    });

    const now = new Date().toISOString();
    await db.insert(invitations).values({
      id: "inv-partner-count",
      userId: partnerLogin.user.id,
      templateId: "the-wedding-times",
      planId: "plan-6m",
      slug: "rina-partner-sample",
      status: "published",
      dataJson: JSON.stringify(TEMPLATE_REGISTRY["the-wedding-times"].dummyData),
      publishedAt: now,
      expiresAt: "2028-01-01T00:00:00.000Z",
      createdAt: now,
      updatedAt: now,
    });

    // Reject javascript: and http:// URLs
    const jsUrlRes = await adminUserPartnerPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${partnerLogin.user.id}/partner`,
          {
            method: "PATCH",
            headers: {
              Cookie: adminLogin.cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              partnerName: "Studio Foto Rina",
              partnerUrl: "javascript:alert(1)",
            }),
          },
        ),
        { id: partnerLogin.user.id },
      ),
    );
    expect(jsUrlRes.status).toBe(400);

    const httpUrlRes = await adminUserPartnerPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${partnerLogin.user.id}/partner`,
          {
            method: "PATCH",
            headers: {
              Cookie: adminLogin.cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              partnerName: "Studio Foto Rina",
              partnerUrl: "http://instagram.com/studio.rina",
            }),
          },
        ),
        { id: partnerLogin.user.id },
      ),
    );
    expect(httpUrlRes.status).toBe(400);

    // Non-existent user returns 404
    const missingUserRes = await adminUserPartnerPatch(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/users/nonexistent-user/partner",
          {
            method: "PATCH",
            headers: {
              Cookie: adminLogin.cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              partnerName: "Studio Foto Rina",
              partnerUrl: "https://instagram.com/studio.rina",
            }),
          },
        ),
        { id: "nonexistent-user" },
      ),
    );
    expect(missingUserRes.status).toBe(404);

    // Valid HTTPS partner configuration succeeds
    const updateRes = await adminUserPartnerPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${partnerLogin.user.id}/partner`,
          {
            method: "PATCH",
            headers: {
              Cookie: adminLogin.cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              partnerName: "Studio Foto Rina",
              partnerUrl: "https://instagram.com/studio.rina",
            }),
          },
        ),
        { id: partnerLogin.user.id },
      ),
    );
    expect(updateRes.status).toBe(200);
    const updateBody = (await updateRes.json()) as {
      data: {
        user: {
          id: string;
          partnerName: string | null;
          partnerUrl: string | null;
          invitationCount: number;
        };
      };
    };
    expect(updateBody.data.user).toMatchObject({
      id: partnerLogin.user.id,
      partnerName: "Studio Foto Rina",
      partnerUrl: "https://instagram.com/studio.rina",
      invitationCount: 1,
    });

    // Search with q & partnersOnly=1 finds active partner
    const listPartnersRes = await adminUsersGet(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/users?q=rina&partnersOnly=1",
          {
            headers: { Cookie: adminLogin.cookie },
          },
        ),
      ),
    );
    expect(listPartnersRes.status).toBe(200);
    const listPartnersBody = (await listPartnersRes.json()) as {
      data: {
        users: Array<{
          id: string;
          partnerName: string | null;
          partnerUrl: string | null;
        }>;
      };
    };
    expect(listPartnersBody.data.users).toHaveLength(1);
    expect(listPartnersBody.data.users[0]?.id).toBe(partnerLogin.user.id);

    // Disable co-branding resets both partnerName and partnerUrl to null
    const disableRes = await adminUserPartnerPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/admin/users/${partnerLogin.user.id}/partner`,
          {
            method: "PATCH",
            headers: {
              Cookie: adminLogin.cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              partnerName: null,
              partnerUrl: "https://should-be-nulled.example.com",
            }),
          },
        ),
        { id: partnerLogin.user.id },
      ),
    );
    expect(disableRes.status).toBe(200);
    const disableBody = (await disableRes.json()) as {
      data: {
        user: { partnerName: string | null; partnerUrl: string | null };
      };
    };
    expect(disableBody.data.user.partnerName).toBeNull();
    expect(disableBody.data.user.partnerUrl).toBeNull();

    const emptyPartnersRes = await adminUsersGet(
      createTestContext(
        new Request(
          "https://test.example.com/api/admin/users?partnersOnly=1",
          {
            headers: { Cookie: adminLogin.cookie },
          },
        ),
      ),
    );
    const emptyPartnersBody = (await emptyPartnersRes.json()) as {
      data: { users: Array<{ id: string }> };
    };
    expect(emptyPartnersBody.data.users).toHaveLength(0);
  });
});

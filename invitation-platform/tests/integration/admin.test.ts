import { experimental_AstroContainer as AstroContainer } from "astro/container";
import reactRenderer from "@astrojs/react/server.js";
import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  authOtps,
  createDb,
  invitations,
  orders,
  sessions,
  users,
} from "@/db/client";
import { SEED_PLANS, SEED_TEMPLATES } from "@/db/seed-data";
import AdminPage from "@/pages/admin/index.astro";
import { GET as adminInvitationsGet } from "@/pages/api/admin/invitations/index";
import { PATCH as adminInvitationOverridePatch } from "@/pages/api/admin/invitations/[id]/override";
import { GET as adminOrdersGet } from "@/pages/api/admin/orders/index";
import { GET as adminOverviewGet } from "@/pages/api/admin/overview";
import { GET as adminPlansGet } from "@/pages/api/admin/plans/index";
import { PATCH as adminPlanPatch } from "@/pages/api/admin/plans/[id]";
import { GET as adminTemplatesGet } from "@/pages/api/admin/templates/index";
import { PATCH as adminTemplatePatch } from "@/pages/api/admin/templates/[id]";
import { POST as requestOtpPost } from "@/pages/api/auth/request-otp";
import { POST as verifyOtpPost } from "@/pages/api/auth/verify-otp";
import { GET as publicPlansGet } from "@/pages/api/public/plans";
import { GET as publicTemplatesGet } from "@/pages/api/public/templates";
import { SESSION_COOKIE_NAME } from "@/services/auth/cookies";
import { authMiddlewareHandler } from "@/services/auth/middleware";
import {
  clearMockEmailOutbox,
  getLatestMockEmailFor,
} from "@/services/email/mock.provider";
import { TEMPLATE_REGISTRY } from "@/templates/registry";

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

function extractOtpFromEmailText(text: string | undefined): string {
  const match = text?.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error(`OTP code not found in email text: ${text ?? ""}`);
  }
  return match[1];
}

function extractSessionCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) {
    throw new Error("Expected Set-Cookie header");
  }
  const cookiePair = setCookieHeader.split(";")[0]?.trim();
  if (!cookiePair || !cookiePair.startsWith(`${SESSION_COOKIE_NAME}=`)) {
    throw new Error(`Unexpected Set-Cookie header: ${setCookieHeader}`);
  }
  return cookiePair;
}

async function loginViaOtp(params: {
  email: string;
  name?: string;
  extraVerifyBody?: Record<string, unknown>;
}): Promise<{ cookie: string; user: { id: string; email: string; role: string } }> {
  const reqOtp = await requestOtpPost(
    createTestContext(
      new Request("https://test.example.com/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: params.email,
          turnstileToken: "valid-mock-token",
          ...(params.extraVerifyBody ?? {}),
        }),
      }),
    ),
  );
  expect(reqOtp.status).toBe(200);

  const code = extractOtpFromEmailText(
    getLatestMockEmailFor(params.email.toLowerCase())?.text,
  );

  const verifyRes = await verifyOtpPost(
    createTestContext(
      new Request("https://test.example.com/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: params.email,
          code,
          name: params.name,
          ...(params.extraVerifyBody ?? {}),
        }),
      }),
    ),
  );
  expect(verifyRes.status).toBe(200);

  const body = (await verifyRes.json()) as {
    ok: boolean;
    data: { user: { id: string; email: string; role: string } };
  };

  return {
    cookie: extractSessionCookiePair(verifyRes.headers.get("Set-Cookie")),
    user: body.data.user,
  };
}

async function restoreBaselineReferenceData() {
  for (const plan of SEED_PLANS) {
    await env.DB.prepare(
      `INSERT INTO plans (id, name, price_idr, duration_months, max_photos, allow_custom_music, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         price_idr = excluded.price_idr,
         duration_months = excluded.duration_months,
         max_photos = excluded.max_photos,
         allow_custom_music = excluded.allow_custom_music,
         is_active = excluded.is_active`,
    )
      .bind(
        plan.id,
        plan.name,
        plan.priceIdr,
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
    await db.delete(invitations);
    await db.delete(sessions);
    await db.delete(authOtps);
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
      "/api/admin/templates",
      "/api/admin/templates/the-wedding-times",
      "/api/admin/invitations",
      "/api/admin/invitations/inv-1/override",
      "/api/admin/orders",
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

  it("rejects client-role users with 403 on /api/admin/* and /admin, and ignores role injection in OTP auth", async () => {
    // Attempt privilege escalation via role: 'admin' in request-otp & verify-otp
    const { cookie: clientCookie, user } = await loginViaOtp({
      email: "attacker-client@example.com",
      name: "Attacker Client",
      extraVerifyBody: { role: "admin" },
    });

    expect(user.role).toBe("client");

    const db = createDb(env.DB);
    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    expect(dbUser?.role).toBe("client");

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
  });

  it("allows admin to view overview, update plan price without altering historical order amount_idr, toggle templates, search invitations, override slug/status/expires_at, and inspect orders", async () => {
    const db = createDb(env.DB);

    // 1. Seed an admin account & a client customer with invitations & orders
    const adminLogin = await loginViaOtp({
      email: "ops-lead@example.com",
      name: "Ops Lead",
    });
    await db
      .update(users)
      .set({ role: "admin" })
      .where(eq(users.id, adminLogin.user.id));

    const clientLogin = await loginViaOtp({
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
          maxPhotos: number;
          allowCustomMusic: boolean;
        };
      };
    };
    expect(updatedPlanBody.data.plan.priceIdr).toBe(129000);
    expect(updatedPlanBody.data.plan.maxPhotos).toBe(15);
    expect(updatedPlanBody.data.plan.allowCustomMusic).toBe(true);

    // Verify public plans reflects new price, while historical order keeps 99000
    const pubPlansRes = await publicPlansGet(
      createTestContext(
        new Request("https://test.example.com/api/public/plans"),
      ),
    );
    const pubPlansBody = (await pubPlansRes.json()) as {
      data: { plans: Array<{ id: string; priceIdr: number }> };
    };
    const updatedPublic6m = pubPlansBody.data.plans.find(
      (p) => p.id === "plan-6m",
    );
    expect(updatedPublic6m?.priceIdr).toBe(129000);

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
          authProvider: "email_otp",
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
          authProvider: "email_otp",
        },
      } as App.Locals,
    });
    expect(clientPageRes.status).toBe(403);
  });
});

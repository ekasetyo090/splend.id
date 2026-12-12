import { env } from "cloudflare:workers";
import { asc } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createDb, creditBundles, plans, templates } from "@/db/client";

describe("D1 Drizzle schema, migrations & seed verification", () => {
  it("loads seeded plans (6 & 12 months), credit bundles, and all 6 templates via Drizzle", async () => {
    const db = createDb(env.DB);

    const allPlans = await db.select().from(plans).orderBy(asc(plans.durationMonths));
    expect(allPlans.map((p) => p.id)).toEqual(["plan-6m", "plan-12m"]);
    expect(allPlans[0]?.durationMonths).toBe(6);
    expect(allPlans[0]?.creditCost).toBe(1);
    expect(allPlans[1]?.durationMonths).toBe(12);
    expect(allPlans[1]?.creditCost).toBe(2);

    const allBundles = await db
      .select()
      .from(creditBundles)
      .orderBy(asc(creditBundles.credits));
    expect(allBundles.map((b) => b.id)).toEqual(["wo-5-credits", "wo-10-credits"]);
    expect(allBundles[0]?.credits).toBe(5);
    expect(allBundles[1]?.credits).toBe(10);

    const allTemplates = await db
      .select()
      .from(templates)
      .orderBy(asc(templates.sortOrder));
    expect(allTemplates.map((t) => t.id)).toEqual([
      "the-wedding-times",
      "airmail-to-forever",
      "boarding-pass",
      "full-foto",
      "instawedding",
      "scrapbook-v2",
    ]);
  });

  it("has all 15 schema tables created in SQLite/D1 including credit tables and columns", async () => {
    const { results } = await env.DB.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations' ORDER BY name`,
    ).all<{ name: string }>();

    expect(results.map((r) => r.name)).toEqual([
      "credit_bundles",
      "credit_orders",
      "credit_transactions",
      "guests",
      "invitations",
      "media_assets",
      "orders",
      "password_reset_tokens",
      "pending_registrations",
      "plans",
      "promo_codes",
      "rsvps",
      "sessions",
      "templates",
      "users",
    ]);

    const plansCols = await env.DB.prepare(`PRAGMA table_info(plans)`).all<{
      name: string;
    }>();
    expect(plansCols.results.map((c) => c.name)).toEqual(
      expect.arrayContaining(["original_price_idr", "promo_label", "credit_cost"]),
    );

    const ordersCols = await env.DB.prepare(`PRAGMA table_info(orders)`).all<{
      name: string;
    }>();
    expect(ordersCols.results.map((c) => c.name)).toEqual(
      expect.arrayContaining(["promo_code", "discount_idr", "credits_used"]),
    );

    const usersCols = await env.DB.prepare(`PRAGMA table_info(users)`).all<{
      name: string;
    }>();
    expect(usersCols.results.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        "partner_name",
        "partner_url",
        "can_self_cobrand",
        "credit_balance",
      ]),
    );
  });
});

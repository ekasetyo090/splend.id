import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll } from "vitest";
import { SEED_CREDIT_BUNDLES, SEED_PLANS, SEED_TEMPLATES } from "@/db/seed-data";

beforeAll(async () => {
  if (env.TEST_MIGRATIONS && env.TEST_MIGRATIONS.length > 0) {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  }

  // Ensure baseline reference rows (plans, credit bundles & templates) exist for integration tests
  for (const plan of SEED_PLANS) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO plans (id, name, price_idr, original_price_idr, promo_label, duration_months, max_photos, allow_custom_music, credit_cost, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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

  for (const bundle of SEED_CREDIT_BUNDLES) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO credit_bundles (id, name, description, credits, price_idr, original_price_idr, promo_label, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        bundle.createdAt,
        bundle.updatedAt,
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
});

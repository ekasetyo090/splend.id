-- Initial seed data for plans, credit bundles, and templates (idempotent upsert)

INSERT OR IGNORE INTO plans (id, name, price_idr, duration_months, max_photos, allow_custom_music, credit_cost, is_active)
VALUES
  ('plan-6m', 'Paket 6 Bulan', 99000, 6, 10, 0, 1, 1),
  ('plan-12m', 'Paket 12 Bulan', 149000, 12, 25, 1, 2, 1);

UPDATE plans SET credit_cost = 1 WHERE id = 'plan-6m' AND credit_cost IS NULL;
UPDATE plans SET credit_cost = 2 WHERE id = 'plan-12m' AND credit_cost IS NULL;

INSERT OR IGNORE INTO credit_bundles (id, name, description, credits, price_idr, original_price_idr, promo_label, is_active, created_at, updated_at)
VALUES
  ('wo-5-credits', 'Bundling Mitra 5 Kredit', 'Cocok untuk Wedding Organizer & studio foto pemula — hemat hingga 44% per undangan.', 5, 275000, 495000, 'Hemat 44%', 1, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z'),
  ('wo-10-credits', 'Bundling Mitra 10 Kredit', 'Paket favorit agensi & studio foto aktif — hemat hingga 49% per undangan.', 10, 500000, 990000, 'Hemat 49%', 1, '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z');

INSERT INTO templates (id, name, category, description, thumbnail_url, is_active, sort_order, created_at)
VALUES
  ('the-wedding-times', 'The Wedding Times', 'editorial', 'Desain koran klasik edisi spesial dengan tipografi editorial elegan.', '/templates/the-wedding-times/thumbnail.png', 1, 1, '2026-12-09T00:00:00.000Z'),
  ('airmail-to-forever', 'Airmail to Forever', 'vintage', 'Tema surat cinta pos udara vintage dengan perangko, tulisan tangan, dan nuansa romantis.', '/templates/airmail-to-forever/thumbnail.png', 1, 2, '2026-12-09T00:00:00.000Z'),
  ('boarding-pass', 'Boarding Pass', 'creative', 'Undangan unik berbentuk tiket penerbangan menuju hari bahagia bersama pasangan.', '/templates/boarding-pass/thumbnail.png', 1, 3, '2026-12-09T00:00:00.000Z'),
  ('full-foto', 'The Lookbook', 'editorial', 'Gaya editorial majalah foto prewedding modern dengan bingkai potret elegan, tipografi kontemporer, dan dukungan 12 tema warna.', '/templates/full-foto/thumbnail.png', 1, 4, '2026-12-09T00:00:00.000Z'),
  ('instawedding', 'Instawedding', 'modern', 'Gaya feed media sosial interaktif yang akrab, modern, dan memikat tamu muda.', '/templates/instawedding/thumbnail.png', 1, 5, '2026-12-09T00:00:00.000Z'),
  ('scrapbook-v2', 'Scrapbook v2', 'vintage', 'Album kenangan scrapbook hangat dengan kolase foto polaroid dan catatan pribadi.', '/templates/scrapbook-v2/thumbnail.png', 1, 6, '2026-12-09T00:00:00.000Z')
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  category = excluded.category,
  description = excluded.description,
  thumbnail_url = excluded.thumbnail_url,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

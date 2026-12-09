-- Initial seed data for plans and templates (idempotent)

INSERT OR IGNORE INTO plans (id, name, price_idr, duration_months, max_photos, allow_custom_music, is_active)
VALUES
  ('plan-6m', 'Paket 6 Bulan', 99000, 6, 10, 0, 1),
  ('plan-12m', 'Paket 12 Bulan', 149000, 12, 25, 1, 1);

INSERT OR IGNORE INTO templates (id, name, category, description, thumbnail_url, is_active, sort_order, created_at)
VALUES
  ('the-wedding-times', 'The Wedding Times', 'editorial', 'Desain koran klasik bergaya Vogue Special Edition dengan tipografi editorial elegan.', '/images/templates/the-wedding-times.webp', 1, 1, '2026-12-09T00:00:00.000Z'),
  ('airmail-to-forever', 'Airmail to Forever', 'vintage', 'Tema surat cinta pos udara vintage dengan perangko, tulisan tangan, dan nuansa romantis.', '/images/templates/airmail-to-forever.webp', 1, 2, '2026-12-09T00:00:00.000Z'),
  ('boarding-pass', 'Boarding Pass', 'creative', 'Undangan unik berbentuk tiket penerbangan menuju hari bahagia bersama pasangan.', '/images/templates/boarding-pass.webp', 1, 3, '2026-12-09T00:00:00.000Z'),
  ('full-foto', 'Full Foto', 'minimalist', 'Layout foto layar penuh yang dramatis dan modern untuk menonjolkan potret prewedding.', '/images/templates/full-foto.webp', 1, 4, '2026-12-09T00:00:00.000Z'),
  ('instawedding', 'Instawedding', 'modern', 'Gaya feed media sosial interaktif yang akrab, modern, dan memikat tamu muda.', '/images/templates/instawedding.webp', 1, 5, '2026-12-09T00:00:00.000Z'),
  ('scrapbook-v2', 'Scrapbook v2', 'vintage', 'Album kenangan scrapbook hangat dengan kolase foto polaroid dan catatan pribadi.', '/images/templates/scrapbook-v2.webp', 1, 6, '2026-12-09T00:00:00.000Z');

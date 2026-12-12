# TASKS.md — Rencana Eksekusi Bertahap (AI Work Checklist)

> **Cara Menggunakan Dokumen Ini (Untuk Model AI "Hidrogen High"):**
> 1. Baca `docs/ARCHITECTURE.md`, `docs/SCHEMA.md`, dan `docs/TESTING_STRATEGY.md` sebelum memulai.
> 2. Kerjakan **hanya 1 Task / Sub-fase** dalam satu siklus.
> 3. Setiap Task memiliki **Definition of Done (DoD)** — jangan centang `[x]` atau lanjut ke Task berikutnya sebelum seluruh perintah verifikasi (`typecheck`, `lint`, `test`) lulus 100%.

---

## Fase 1 — Fondasi Proyek, Database D1 & Testing Harness

### [x] Task 1.1 — Inisialisasi Proyek Astro + Cloudflare Workers
- Inisialisasi proyek Astro + TypeScript (`strict: true`) + `@astrojs/cloudflare` + React + Tailwind di folder `invitation-platform/`.
- Buat `wrangler.jsonc` dengan:
  - `compatibility_date` terbaru.
  - Binding `DB` (D1) dan `MEDIA_BUCKET` (R2).
  - `observability.enabled: true` dan `observability.traces.enabled: true`.
  - Cron trigger harian (`"0 2 * * *"`).
- Jalankan `wrangler types` untuk menghasilkan tipe `Env`.
- Buat `.dev.vars.example` (dan pastikan `.dev.vars` masuk `.gitignore`).
- **DoD:** `npm run typecheck` dan `npm run build` sukses tanpa error.

### [x] Task 1.2 — Skema Database D1 (Drizzle) & Migrasi Awal
- Buat `src/db/schema.ts` persis sesuai `docs/SCHEMA.md` (10 tabel + index).
- Generate file migrasi SQL di `drizzle/`.
- Buat seed data awal untuk `plans` (`plan-6m`, `plan-12m`) dan `templates` (`the-wedding-times`).
- **DoD:** Migrasi berjalan bersih di D1 lokal dan terverifikasi lewat tes koneksi D1.

### [x] Task 1.3 — Core Domain Logic & Unit Tests
- Implementasikan `src/core/`:
  - `schemas/invitation.ts` (`InvitationDataSchema` dengan Zod)
  - `security/slug.ts` (validator slug + reserved slugs)
  - `pricing/lifecycle.ts` (kalkulasi `expires_at` untuk aktivasi & perpanjangan)
  - `whatsapp/share.ts` (generator link personal & pesan WA)
- Setup Vitest dengan 2 project (`unit` dan `integration` berbasis `@cloudflare/vitest-pool-workers`).
- Tulis seluruh Unit Test di `tests/unit/` sesuai `docs/TESTING_STRATEGY.md`.
- **DoD:** `npm run typecheck`, `npm run lint`, dan `npm run test:unit` lulus 100%.

### [x] Task 1.4 — Sistem Autentikasi (Email OTP + Session Cookie) & Turnstile
- Implementasikan `src/services/email/` (interface + `MockEmailProvider` + `ResendEmailProvider`).
- Implementasikan `src/services/turnstile/` (verifikasi server-side + bypass aman khusus mode test).
- Implementasikan `/api/auth/request-otp`, `/api/auth/verify-otp`, `/api/auth/logout`, `/api/auth/me` serta middleware proteksi `/dashboard/*` dan `/api/dashboard/*`.
- Tulis `tests/integration/auth.test.ts`.
- **DoD:** `npm run test` lulus 100%.

---

## Fase 2 — Engine Template, Client Builder & Halaman Publik

### [x] Task 2.1 — Template Registry & Migrasi Template `the-wedding-times` (dan 5 Template Lainnya)
- Buat `src/templates/registry.ts` (metadata template + dummy data valid `InvitationData` untuk Live Demo).
- Migrasikan template HTML/CSS/JS murni `the-wedding-times` (dari folder induk workspace) ke `src/templates/the-wedding-times/index.astro` agar membaca props `{ data, guestName, isPreview, slug }`.
- Pastikan tidak ada penggunaan `set:html` pada input user dan script/CSS terisolasi.
- Buat halaman publik `/u/[slug].astro` (SSR + OpenGraph WhatsApp + tampilan kadaluarsa untuk status `expired` + `404` untuk `draft`).
- Buat halaman Live Demo `/demo/[template].astro`.
- **DoD:** `/demo/the-wedding-times` dan `/u/[slug]` (status `published`) ter-render sempurna; integration test status `draft`/`published`/`expired` lulus.

### [x] Task 2.2 — CRUD Undangan Klien & Upload Media R2
- Implementasikan endpoint `/api/dashboard/invitations` (`GET`, `POST`, `PATCH`, `DELETE`) dengan validasi kepemilikan `user_id` ketat.
- Implementasikan `src/services/storage/` dan endpoint upload/delete R2 (`/api/dashboard/invitations/:id/media`) lengkap dengan cek *magic bytes*, batas ukuran, dan kuota `plans.max_photos`.
- Tulis `tests/integration/authorization-idor.test.ts` dan `tests/integration/media-upload.test.ts`.
- **DoD:** Seluruh tes anti-IDOR dan validasi upload R2 lulus 100%.

### [x] Task 2.3 — Client Editor & Live Preview UI (React Islands)
- Bangun UI Dashboard (`/dashboard`) dan Invitation Editor (`/dashboard/invitations/[id]/edit`):
  - Form terstruktur sesuai `InvitationDataSchema` (Mempelai, Acara, Galeri dengan kompresi WebP client-side, Love Story, Amplop Digital, Pengaturan).
  - Switcher ganti template 1 klik.
  - Panel **Live Preview** real-time (dengan watermark jika status masih `draft`).
- **DoD:** `npm run typecheck`, `npm run lint`, dan `npm run build` lulus tanpa error.

### [x] Task 2.4 — Manajemen Tamu (WhatsApp) & Sistem RSVP/Buku Tamu
- Implementasikan endpoint CRUD `guests` + UI Manajemen Tamu dengan tombol copy link personal (`?to=...`) & tombol share langsung ke WhatsApp.
- Implementasikan endpoint publik `GET/POST /api/public/invitations/:slug/rsvp` (wajib Turnstile + hanya status `published`) dan endpoint moderasi/export CSV di `/api/dashboard/invitations/:id/rsvps`.
- Tulis `tests/integration/public-rsvp.test.ts` (termasuk tes anti-XSS & Turnstile).
- **DoD:** `npm run test` lulus 100%.

---

## Fase 3 — Showcase & Pembayaran Otomatis (Tripay Adapter)

### [x] Task 3.1 — Implementasi `PaymentGatewayAdapter` (`TripayAdapter` + `MockPaymentAdapter`)
- Implementasikan `src/services/payment/types.ts`, `factory.ts`, `tripay.adapter.ts`, dan `mock.adapter.ts`.
- Tulis unit test lengkap untuk signature HMAC-SHA256 & parser status Tripay di `tests/unit/tripay-adapter.test.ts`.
- **DoD:** `npm run test:unit` lulus 100%.

### [x] Task 3.2 — Endpoint Checkout & Webhook Tripay Idempoten
- Implementasikan `POST /api/payments/checkout`, `GET /api/payments/orders/:orderCode`, dan `POST /api/payments/webhooks/tripay`.
- Pastikan update `orders` + aktivasi/perpanjangan `invitations` berjalan atomik via `DB.batch(...)` dan 100% idempoten.
- Kirim notifikasi email otomatis setelah pembayaran terkonfirmasi.
- Tulis `tests/integration/payment-webhook.test.ts` (signature palsu, aktivasi baru, renewal aktif, renewal expired, idempotency duplikat).
- **DoD:** `npm run test` lulus 100%.

### [x] Task 3.3 — Halaman Showcase, Katalog & Alur Checkout UI
- Bangun halaman utama `/` (Showcase katalog template, fitur, daftar harga paket 6 & 12 bulan, tombol Live Demo, CTA "Buat Undangan").
- Bangun halaman/modal Checkout di Dashboard (pilih paket 6/12 bulan, pilih metode pembayaran Tripay, redirect ke `checkoutUrl`, halaman status pembayaran).
- **DoD:** `npm run typecheck`, `npm run lint`, dan `npm run build` lulus.

---

## Fase 4 — Otomatisasi Cron, E2E Testing & CI/CD Production

### [x] Task 4.1 — Cron Job Maintenance (Auto-Expire & Cleanup R2)
- Implementasikan `src/cron/daily-maintenance.ts`:
  - Ubah undangan `published` yang melewati `expires_at` menjadi `expired`.
  - Arsipkan undangan `expired` > 30 hari & hapus aset R2 terkait.
  - Bersihkan aset R2 dari `draft` > 30 hari tanpa order aktif.
- Tulis `tests/integration/cron-maintenance.test.ts`.
- **DoD:** `npm run test` lulus 100%.

### [x] Task 4.2 — End-to-End Testing (Playwright) & GitHub Actions CI
- Setup Playwright dan tulis `tests/e2e/full-journey.spec.ts` sesuai `docs/TESTING_STRATEGY.md`.
- Buat `.github/workflows/ci.yml` dengan quality gate (`typecheck` -> `lint` -> `test` -> `build`).
- **DoD:** `npm run test`, `npm run test:e2e`, dan `npm run build` seluruhnya hijau 100%.

### [x] Task 4.3 — Verifikasi Sandbox Tripay & Go-Live Checklist
- Buat checklist konfigurasi final di `docs/DEPLOY_CHECKLIST.md` untuk D1, R2, `wrangler secret put` (Tripay Sandbox -> Production), verifikasi webhook Tripay Sandbox, dan verifikasi Cloudflare Workers Logs & Traces sebelum go-live.
- Siap eksekusi manual operator untuk provisioning D1/R2 remote, pasang secrets produksi (`wrangler secret put`), uji Tripay Sandbox, dan deploy perdana.





## Fase 5 — Mini Admin Panel (`/admin`) & Operasional Customer

### [x] Task 5.1 — Middleware Role Admin & API `/api/admin/*`
- Tambahkan middleware otorisasi untuk `/admin/*` dan `/api/admin/*` yang wajib memeriksa session valid DAN `user.role === 'admin'` (`401` jika belum login, `403` jika `client`).
- Pastikan tidak ada endpoint publik/auth yang menerima field `role` dari input user (anti-privilege escalation).
- Implementasikan endpoint:
  - `GET /api/admin/overview` (ringkasan total user, undangan per status, order `paid`, omzet IDR).
  - `GET /api/admin/plans` & `PATCH /api/admin/plans/:id` (update harga, durasi, kuota foto, status aktif tanpa mengubah `amount_idr` order lama).
  - `GET /api/admin/templates` & `PATCH /api/admin/templates/:id` (toggle `is_active` & `sort_order`).
  - `GET /api/admin/invitations?q=...` (cari berdasarkan `slug` atau `email` pemilik).
  - `PATCH /api/admin/invitations/:id/override` (aksi CS: ubah `slug`, `status`, atau perpanjang/aktifkan `expires_at` manual).
  - `GET /api/admin/orders?status=...` (daftar transaksi terbaru & `gateway_ref`).
- **DoD:** `npm run typecheck` dan `npm run lint` lulus tanpa error.

### [x] Task 5.2 — UI Mini Admin Panel (`/admin`)
- Bangun halaman `/admin` dengan React Islands (tab: Ringkasan, Kelola Harga/Paket, Kelola Template, Pencarian Customer & Undangan, Daftar Transaksi).
- Sertakan modal konfirmasi sebelum menyimpan perubahan harga atau melakukan override status/masa aktif undangan customer.
- **DoD:** `npm run typecheck`, `npm run lint`, dan `npm run build` lulus 100%.

### [x] Task 5.3 — Integration Tests Admin (`tests/integration/admin.test.ts`)
- Uji akses tanpa login (`401`) dan akses user `role = 'client'` (`403`) ke `/api/admin/*`.
- Uji user `role = 'admin'` dapat update harga `plans` (order lama tetap menyimpan `amount_idr` lama), toggle template `is_active`, cari undangan via email/slug, dan override `expires_at`/`slug`.
- Pastikan registrasi/verifikasi OTP tetap menolak/mengabaikan upaya injeksi `role: 'admin'`.
- **DoD:** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, dan `npm run build` seluruhnya hijau 100%.

---

## Fase 6 — Pembaruan Sistem Autentikasi (`Email + Password`, `Google OAuth PKCE`, `Pre-Signup OTP` & `Password Policy`)

### [x] Task 6.1 — Migrasi ke Email + Password, Google OAuth 2.0 PKCE & Lupa/Reset Password
- Ganti alur login OTP harian dengan **Email + Password** (`PBKDF2-SHA256`), **Google OAuth 2.0 + PKCE (`S256`)**, serta **Lupa/Reset Password** (`password_reset_tokens` TTL 15 menit, pencabutan seluruh session lama saat reset).
- Hapus tabel `auth_otps` pada migrasi `0002_drop_auth_otps.sql` (setelah `0001_add_password_and_google_auth.sql`) dan perbarui UI `/login` (`LoginForm.tsx`) ke desain Editorial Luxury.

### [x] Task 6.2 — Pre-Signup OTP Verifikasi Email saat Pendaftaran
- Tambahkan tabel `pending_registrations` (`src/db/schema.ts` & migrasi Drizzle `0003_sticky_omega_sentinel.sql`) untuk menyimpan registrasi tertunda hingga kode OTP 6 digit terverifikasi (TTL 10 menit, maks 5 percobaan).
- Perbarui `POST /api/auth/register` menjadi tahap request OTP (kirim 1 email via `buildRegistrationOtpEmail`, belum membuat `users` atau `sessions`) dan tambahkan `POST /api/auth/register/verify` untuk memvalidasi OTP, memindahkan user ke `users` (`role = 'client'`), menghapus `pending_registrations`, dan menerbitkan session cookie.
- Pastikan `POST /api/auth/login` dan Google OAuth mengirim **0 email**, serta `src/cron/daily-maintenance.ts` membersihkan `pending_registrations` dan `password_reset_tokens` kadaluarsa.

### [x] Task 6.3 — Password Strength Policy & Google OAuth Placeholder Guard
- Implementasikan `src/core/security/password-policy.ts` (`StrongPasswordSchema` & `evaluatePasswordStrength`) dan `PasswordStrengthIndicator.tsx` pada form daftar & reset password (meter 4 segmen, checklist syarat, toggle visibility, konfirmasi password) dengan tetap menjaga kompatibilitas login akun lama.
- Implementasikan guard `isGoogleOAuthConfigured(env)` (`src/services/auth/google.provider.ts`) agar nilai kosong maupun placeholder dari `.dev.vars.example` tidak memicu error OAuth dan menonaktifkan tombol Google secara informatif di UI.
- **DoD:** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, dan `npm run build` lulus 100%.

---

## Fase 7 — Redesain Editorial, UX Editor & Live Preview, `The Lookbook`, Multi-Social, QRIS & Clean Copy

### [x] Task 7.1 — Redesain Editorial Luxury, Thumbnail Nyata & Hero Anti-Overlap
- Redesain landing page `/`, `/dashboard`, `/admin`, dan `/login` bergaya Editorial Luxury responsif penuh tanpa horizontal overflow (`390x844` hingga desktop lebar).
- Tangkap thumbnail nyata keenam template (`public/templates/*/thumbnail.png`) dan tambahkan verifikasi E2E Hero anti-overlap & loading thumbnail di `tests/e2e/full-journey.spec.ts`.

### [x] Task 7.2 — `The Lookbook` (`full-foto`), 12 Tema Warna, Musik, Nav Thumbs, Multi-Social & QRIS
- Perbarui nama tampilan `full-foto` menjadi **The Lookbook**, implementasikan hero dua lapis edge-to-edge dan `background-attachment: fixed` khusus desktop (`>=1024px` dengan pointer halus).
- Integrasikan 12 preset warna (`THEME_PRESET_IDS`) + mode `light`/`dark`, pemutar musik latar (`MusicPlayer.astro`), 6 slot `meta.navThumbs` dengan pemakaian ulang/reset aset di editor, 5 platform media sosial (`SocialLinks.astro`: Instagram, Threads, X/Twitter, TikTok, Facebook), kartu QRIS + Unduh QRIS (`GiftQrisBox.astro`), serta footer `Dear Cupid` (`CreditBrandingFooter.astro`).

### [x] Task 7.3 — Peningkatan UX Editor & Live Preview serta Clean Public Copywriting
- Tingkatkan `InvitationEditor.tsx` & `/dashboard/invitations/[id]/preview.astro`: debounced Live Preview (350 ms) dengan indikator *Preview tertahan*, auto-save debounced (1.6 detik), *save-before-checkout* & *save-before-full-preview* (`ensureSavedBeforeAction`), *smart cover/content preview*, serta preservasi `scrollY` iframe.
- Bersihkan seluruh copy publik/klien dari istilah teknis/vendor internal (`Cloudflare`, `Workers`, `D1`, `Tripay`, `Turnstile`, `WebP`, `Vogue`, dan query `?to=...` mentah) dengan regression guard otomatis di `tests/integration/public-pages.test.ts`.
- **DoD:** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, dan `npm run build` lulus 100%.

---

## Fase 8 — Promo Codes, Paket Fleksibel (`Dynamic Most Popular`), Co-Branding Mitra & CI Fix

### [x] Task 8.1 — Sistem Promo Paket, Kode Voucher Diskon & Paket Fleksibel
- Perbarui `plans` (`original_price_idr`, `promo_label`), `orders` (`promo_code`, `discount_idr`), serta tambahkan tabel `promo_codes` pada migrasi `0004_tan_surge.sql`.
- Implementasikan `src/core/pricing/promo.ts` (`MIN_PAYABLE_AMOUNT_IDR = 10_000`, `evaluatePromoDiscount`) dan `src/core/pricing/plans.ts` (`resolveMostPopularPlanId` dinamis berdasarkan `orders.status = 'paid'`).
- Tambahkan CRUD paket fleksibel di Admin (`POST /api/admin/plans`, `PATCH/DELETE /api/admin/plans/:id` dengan proteksi `409 PLAN_IN_USE`), CRUD `promo_codes` (`/api/admin/promos*`), `POST /api/payments/validate-promo`, validasi diskon server-side di `POST /api/payments/checkout`, increment `used_count` atomik & idempoten pada webhook `PAID`, serta UI `AdminPlansTab.tsx`, `AdminPromosTab.tsx`, `CheckoutModal.tsx`, dan `OrderStatusClient.tsx`.

### [x] Task 8.2 — Mitra Co-Branding & Perbaikan GitHub Actions CI
- Tambahkan kolom `users.partner_name` dan `users.partner_url` pada migrasi `0005_good_stryfe.sql`.
- Implementasikan `GET /api/admin/users`, `PATCH /api/admin/users/:id/partner` (khusus `admin`, validasi `https://`), tab **Mitra Co-Branding** (`AdminPartnersTab.tsx`), serta rendering footer mitra ter-escape bersama `"Powered by Dear Cupid"` dan CTA `https://dearcupid.my.id` di `CreditBrandingFooter.astro`.
- Perbaiki `.github/workflows/ci.yml` dengan memindahkan pengecekan `CLOUDFLARE_API_TOKEN` ke step `cf-check` di dalam job `deploy` agar pipeline tetap berjalan bersih ketika secret deploy belum diisi.
- **DoD:** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, dan `npm run build` lulus 100%.

---

## Fase 9 — FAQ & Hubungi Admin, `FintarAdapter` (`fintar.id`) + Failover Opsional, dan Aset Promosi

### [x] Task 9.1 — Section FAQ, Konfigurasi Kontak Admin & Tautan Bantuan Dashboard
- Tambahkan variabel opsional `PUBLIC_SUPPORT_WHATSAPP` dan `PUBLIC_SUPPORT_EMAIL` di `src/services/config/env.ts`, `src/services/config/support.ts`, dan `.dev.vars.example`.
- Tambahkan tautan navigasi `FAQ`, section **FAQ (Pertanyaan yang Sering Diajukan)** bergaya Editorial Luxury (`<details>` accordion), serta blok CTA **Masih Punya Pertanyaan? Hubungi Admin** (tombol WhatsApp bila dikonfigurasi + Email Admin) dan tautan footer di `src/pages/index.astro` maupun `src/layouts/DashboardLayout.astro`.
- Pastikan 0 istilah teknis/vendor bocor pada teks user-facing (diuji via anti-leak regression guard di `tests/integration/public-pages.test.ts` + `tests/unit/support-contact.test.ts`).

### [x] Task 9.2 — `FintarAdapter` (`fintar.id`), Failover Opsional & Webhook `/api/payments/webhooks/fintar`
- Implementasikan `src/services/payment/fintar.adapter.ts` (`POST /v1/transactions`, `Idempotency-Key`, verifikasi HMAC-SHA256 `Fintar-Signature-V1` via Web Crypto API dengan toleransi anti-replay `<= 300` detik, parser `payment.paid`/`payment.expired`/`payment.failed`).
- Perluas `src/services/payment/factory.ts`, `payment.service.ts`, `checkout.ts`, `OrderStatusClient.tsx`, dan tambahkan `POST /api/payments/webhooks/fintar` sambil menjaga `TripayAdapter` dan `MockPaymentAdapter` beroperasi paralel dengan dukungan opsional `PAYMENT_FALLBACK_PROVIDER`.
- Tambahkan `tests/unit/fintar-adapter.test.ts` dan perluas `tests/integration/payment-webhook.test.ts`.
- **DoD:** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, dan `npm run build` seluruhnya lulus 100%.

---

## Fase 10 — Paket Bundling & Kredit Mitra (WO)

### [x] Task 10.1 — Skema D1 Kredit Mitra (`0006_easy_ink.sql`), Admin & Client API
- Tambahkan kolom `users.credit_balance`, `plans.credit_cost`, `orders.credits_used`, serta tabel `credit_bundles`, `credit_orders`, dan `credit_transactions` (`src/db/schema.ts`, seed awal `wo-5-credits` & `wo-10-credits` + `credit_cost`).
- Implementasikan `src/services/credits/credits.service.ts` dan endpoints `/api/credits/me`, `/api/credits/checkout`, `/api/credits/mock-complete`, serta `/api/credits/redeem` (conditional atomic deduction `WHERE id = ? AND credit_balance >= ?`, order `amount_idr = 0`, anti-*double-counting* omzet).
- Perluas `processPaymentWebhook` (`src/services/payment/payment.service.ts`) agar webhook Fintar/Tripay menangani `credit_orders` secara atomik & 100% idempoten, serta perbarui `src/services/admin/admin.service.ts` & `/api/admin/credit-bundles*`, `/api/admin/plans*`, `/api/admin/users/:id/credits`.

### [x] Task 10.2 — UI Admin & Dashboard/Checkout Kredit Mitra + Integration Tests
- Perbarui UI `/admin` (`AdminPlansTab.tsx`, `AdminCreditBundlesTab.tsx`, `AdminPartnersTab.tsx`, `AdminPanelClient.tsx`) dan Dashboard/Editor (`/dashboard`, `DashboardClient.tsx`, `CheckoutModal.tsx`, `InvitationEditor.tsx`) agar mitra dapat membeli bundling kredit, melihat mutasi kredit, dan langsung menukar kredit saat aktivasi/perpanjangan undangan.
- Perbarui `tests/integration/db-schema.test.ts` (15 tabel) dan tambahkan `tests/integration/credits.test.ts` (akses admin/IDOR, CRUD bundling & `BUNDLE_IN_USE`, webhook idempoten Fintar/Tripay, penukaran atomik, anti-double-counting omzet, anti-leak UI copy).
- **DoD:** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:e2e`, dan `npm run build` seluruhnya lulus 100%.

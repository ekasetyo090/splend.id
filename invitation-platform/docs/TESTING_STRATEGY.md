# TESTING_STRATEGY.md — Strategi Pengujian & Jaminan Keamanan Kode

> **Aturan Mutlak:** Tidak ada perubahan fitur yang dianggap selesai sebelum seluruh lapisan tes yang relevan ditulis dan lolos 100%.

---

## 1. Piramida & Tooling Pengujian

| Lapisan | Tool | Target | Kapan Dijalankan |
| :--- | :--- | :--- | :--- |
| **1. Static Check** | `astro check && tsc --noEmit` + ESLint | Type safety strict & kualitas kode | Setiap selesai 1 tugas |
| **2. Unit Test** | **Vitest** (`project: unit`, env `node`) | `src/core/**` & helper murni | Setiap selesai 1 tugas |
| **3. Integration Test** | **Vitest** + `@cloudflare/vitest-pool-workers` (`project: integration`) | API endpoints, SSR AstroContainer, D1, R2, Webhook, Auth/IDOR, Cron | Setiap selesai 1 milestone/endpoint |
| **4. E2E Test** | **Playwright** (Chromium) | Alur penuh user & tamu + visual/layout guard di browser nyata | Sebelum rilis / selesai milestone UI |

### Aturan Ketat Pengujian (Non-Negotiable)
- **Dilarang keras melonggarkan atau melewati assertion keamanan** (Turnstile, PBKDF2, magic-bytes, IDOR, signature HMAC Fintar `Fintar-Signature-V1` + anti-replay `<=300s` & Tripay, sanitasi URL `https://`, XSS escaping, anti-privilege-escalation, idempotency webhook) demi membuat tes hijau.
- **Anti-Leak Copywriting Regression Guard:** Tes integrasi (`public-pages.test.ts`) wajib menjaga agar halaman publik `/` dan dashboard tidak membocorkan istilah vendor/teknis internal (`Cloudflare`, `Workers`, `D1`, `R2`, `Tripay`, `Fintar`, `Turnstile`, `WebP`, `Vogue`) maupun contoh query mentah (`?to=Nama+Tamu`, `?to=...`).
- **Isolasi `.dev.vars` saat E2E:** E2E test wajib memakai `tests/e2e/dev-vars-guard.mjs` agar `.dev.vars` milik developer di-backup dan dipulihkan otomatis setelah selesai.

---

## 2. Daftar Aktual Skenario Pengujian

### A. Unit Tests (`tests/unit/` — 11 File)
1. **Validasi Skema Zod & Link Sosial (`invitation-data.test.ts`):**
   - Menerima payload `InvitationData` valid & menerapkan nilai default.
   - Menolak URL `javascript:`, `http://`, atau `data:` di `mapsUrl`, `coverImageUrl`, `gallery`, `meta.navThumbs`, dan `gifts.qrisImageUrl`.
   - Menolak galeri > 25 foto, event kosong, teks melebihi batas karakter, dan `themePreset` tidak dikenal; menerima 12 `themePreset` + `themeMode`.
   - Memvalidasi 6 slot `meta.navThumbs`, 5 platform media sosial pada `PersonSchema`, `gifts.qrisImageUrl`/`qrisCaption`, serta `buildSocialUrl()` (handle vs URL `https://` vs URL berbahaya).
2. **Validasi Slug (`slug.test.ts`):**
   - Menerima `andi-siti-2026`.
   - Menolak huruf besar, spasi, karakter spesial, terlalu pendek (<3), tanda hubung di awal/akhir/ganda, dan *reserved slugs* (`admin`, `api`, `dashboard`, `demo`, `login`, dll.).
3. **Logika Harga, Masa Aktif & Paket Populer (`pricing.test.ts`):**
   - Kalkulasi `expires_at` untuk aktivasi paket 6 bulan dan 12 bulan (`calculatePaidLifecycle`).
   - Kalkulasi `renewal` ketika undangan masih aktif (menambah dari `expires_at` lama) maupun saat `expired` (dimulai ulang dari `now`), serta *end-of-month clamping* UTC (`addMonthsUtc`) dan *grace period* 30 hari.
   - Penentuan paket populer (`resolveMostPopularPlanId`): `0` transaksi `paid` -> `null`, paket aktif terbanyak terpilih, seri -> pilih `priceIdr` lalu `durationMonths` tertinggi, serta mengabaikan paket nonaktif (`isActive = 0`).
4. **Logika Promo & Voucher (`promo.test.ts`):**
   - Normalisasi & format kode voucher (`normalizePromoCode`, `PromoCodeFormatSchema` `^[A-Z0-9_-]{3,32}$`).
   - Evaluasi diskon (`evaluatePromoDiscount`): diskon `%`, `%` dengan batas `maxDiscountIdr`, diskon `fixed`, batas bawah `MIN_PAYABLE_AMOUNT_IDR = 10_000`, serta penolakan voucher nonaktif, belum mulai, kadaluarsa, kuota habis, dan di bawah `minOrderIdr`.
5. **Tripay Adapter (`tripay-adapter.test.ts`):**
   - Verifikasi generasi signature HMAC-SHA256 saat `createInvoice` sesuai spesifikasi Tripay (sandbox & production endpoint).
   - Verifikasi `verifyWebhookSignature` mengembalikan `true` untuk signature valid dan `false` untuk body yang dimodifikasi 1 byte saja atau header `X-Callback-Event` salah.
   - Parsing status Tripay (`PAID` -> `paid`, `EXPIRED` -> `expired`, `FAILED` -> `failed`) serta `MockPaymentAdapter` dan `createPaymentGatewayAdapter` factory.
6. **WhatsApp Generator (`whatsapp.test.ts`):**
   - URL encoding nama tamu dengan spasi & simbol (`Budi & Keluarga` -> `?to=Budi%20%26%20Keluarga`).
   - Normalisasi nomor telepon Indonesia (`0812...` / `812...` -> `62812...`) dan pembangun URL `https://wa.me/...`.
7. **Keamanan Auth & Kriptografi (`security-auth.test.ts`):**
   - Hashing & verifikasi password PBKDF2-SHA256 (`pbkdf2_sha256$100000$<salt>$<hash>`), salt acak 16-byte per user, penolakan iterasi `< 100.000`, format hash rusak, atau password salah.
   - Kebijakan & evaluasi kekuatan password (`StrongPasswordSchema` & `evaluatePasswordStrength`): menolak `<8` karakter, tanpa huruf besar, tanpa huruf kecil, atau tanpa angka; menerima kombinasi valid & menaikkan skor menjadi `Sangat Kuat` (`score = 4`) dengan simbol.
   - Guard kredensial Google OAuth (`isGoogleOAuthConfigured`): menolak string kosong dan placeholder `.dev.vars.example` (`your-*`, `replace-with*`, `example*`, `placeholder`, URL), serta menerima kredensial non-placeholder.
   - Generator OTP 6 digit (`generateOtpCode`) seragam (`/^\d{6}$/`), generator PKCE (`generateCodeVerifier`, `computeCodeChallengeS256`) sesuai RFC 7636, dan validasi `safeRedirectPath` (menolak `//evil.com`, URL eksternal, backslash, dan karakter kontrol).
8. **Template Registry (`template-registry.test.ts`):**
   - Memastikan 6 template (`the-wedding-times`, `airmail-to-forever`, `boarding-pass`, `full-foto` dengan nama `"The Lookbook"` dan kategori `"editorial"`, `instawedding`, `scrapbook-v2`) terdaftar lengkap dengan `thumbnailUrl` dan `dummyData` valid `InvitationDataSchema`.
9. **Template Media Helpers (`template-helpers.test.ts`):**
   - Memverifikasi `resolveTemplateMedia()` untuk fallback otomatis 6 slot `navThumbs`, prioritas URL kustom `meta.navThumbs`, fallback parsial, serta sanitasi/penolakan URL `javascript:` atau `http://`.
10. **Fintar Adapter & Payment Factory (`fintar-adapter.test.ts`):**
   - Memverifikasi `createInvoice` (`POST /v1/transactions`, header `Authorization: Bearer ...`, `Idempotency-Key`, body `external_id`, `order_items`, `customer`, `payment_methods`), `verifyWebhookSignature` (`Fintar-Signature-V1`, toleransi anti-replay `<= 300` detik, tolak 1-byte tamper / header rusak), `parseWebhook` (`payment.paid`, `payment.expired`, `payment.failed`), serta `createPaymentAdapter` & `createFallbackPaymentAdapter`.
11. **Support Contact Helper (`support-contact.test.ts`):**
   - Memverifikasi `resolveSupportContact()` untuk validasi digit WhatsApp (`wa.me`), fallback aman ketika `PUBLIC_SUPPORT_WHATSAPP` kosong/invalid, serta default email `halo@dearcupid.my.id`.

### B. Integration Tests (`tests/integration/` — 10 File, Cloudflare Workers + D1 + R2)
Setiap file tes menggunakan D1 & R2 terisolasi (via Miniflare / `@cloudflare/vitest-pool-workers`) dan menjalankan migrasi Drizzle (`tests/integration/setup.ts`) sebelum tes dimulai.

1. **Auth & Session (`auth.test.ts`):**
   - Tahap Pre-Signup OTP (`POST /api/auth/register`): mengembalikan `200`, mengirim tepat **1 email OTP 6 digit**, menyimpan data sementara di `pending_registrations`, **belum** membuat baris di `users`, dan login sebelum verifikasi ditolak (`401`).
   - Verifikasi OTP (`POST /api/auth/register/verify`): OTP salah menambah `attempts` dan mengembalikan `400`; salah 5 kali ditolak `429`; OTP kadaluarsa/tidak dikenal ditolak `400`; OTP benar memindahkan user ke `users`, menghapus `pending_registrations`, mengembalikan `201`, set cookie `HttpOnly; Secure; SameSite=Lax`, dan `GET /api/auth/me` sukses (`200`).
   - Registrasi email duplikat (`409`, termasuk race condition saat verifikasi), login password benar (`200`, **0 email terkirim**), email/password salah (`401` generik), panduan untuk user Google (`password_hash = null`), kompatibilitas akun lama saat login, serta penegakan `StrongPasswordSchema` (`400 VALIDATION_ERROR`) pada `register` & `reset-password`.
   - Verifikasi Turnstile gagal pada `register`, `login`, dan `forgot-password` -> `403`.
   - Lupa Password (`forgot-password`) -> `200 OK` generik anti-enumerasi; Reset Password (`reset-password`) -> tolak token kadaluarsa, konsumsi token atomik, update password, dan **revoke seluruh session lama** user.
   - Google OAuth (`GET /api/auth/google` & `/api/auth/google/callback`): `0` email terkirim, placeholder kredensial redirect aman ke `/login?error=google_not_configured`, state mismatch (`400`), pembuatan user baru (`auth_provider = 'google'`), account linking aman ketika `email_verified === true` tanpa menimpa `role`/`password_hash`, penolakan `role: "admin"` pada register (anti-privilege escalation), proteksi middleware `/dashboard*`, dan logout.
2. **Anti-IDOR & Otorisasi (`authorization-idor.test.ts`):**
   - Memblokir akses tanpa login ke endpoint dashboard.
   - User B mencoba `GET`, `PATCH`, `DELETE` ke undangan/media milik User A -> **wajib ditolak (`404`/`403`)**.
   - Validasi aturan slug, pencegahan duplikasi slug, dan pembersihan objek R2 saat menghapus draft.
3. **Alur Pembayaran, Promo, Failover & Webhook (`payment-webhook.test.ts`):**
   - Checkout membuat order `pending` di D1; webhook Tripay & Fintar (`POST /api/payments/webhooks/fintar`) dengan signature palsu atau timestamp > 300 detik ditolak (`401`) tanpa mengubah order/draft.
   - Webhook valid (`PAID` / `payment.paid`) mengaktifkan undangan (`published`), menghitung `expires_at`, mengirim **1 email**, dan **100% idempoten** saat callback duplikat.
   - Renewal undangan aktif (menambah dari `expires_at` lama) dan renewal undangan `expired` (mulai dari `now` dan kembali `published`).
   - Webhook `EXPIRED` menandai order `expired` tanpa mempublikasikan draft, serta proteksi anti-IDOR pada `GET /api/payments/orders/:orderCode`.
   - Promo & Voucher (`POST /api/payments/validate-promo` & `checkout`): validasi diskon server-side, snapshot `promo_code` & `discount_idr`, penolakan voucher nonaktif/kadaluarsa/kuota habis, increment `promo_codes.used_count` tepat 1 kali pada webhook `PAID` (dan tidak bertambah pada callback duplikat).
   - Opsional failover: error `502` bersih saat fallback tidak diset, dan otomatis fallback ke adapter cadangan (menyimpan `orders.payment_gateway` sesuai adapter sukses) saat fallback diset.
4. **Halaman Publik & RSVP (`public-rsvp.test.ts`):**
   - Memblokir RSVP & halaman publik saat undangan berstatus `draft` (`404`) atau `expired`.
   - Menegakkan Turnstile, escaping payload XSS (`<script>...`) pada SSR HTML, moderasi `is_hidden`, dan export CSV RSVP.
   - CRUD tamu (`guests`) beserta pembuatan link personal `?to=...` dan URL share WhatsApp.
5. **Upload Media R2 (`media-upload.test.ts`):**
   - Upload WebP/JPEG valid -> tersimpan di R2 & `media_assets`, disajikan via `/api/media/[...key]`, dan terhapus bersih.
   - Penolakan file `.exe` / `.html` yang disamarkan header-nya sebagai `image/png` melalui inspeksi *magic bytes* (`400`).
   - Penolakan file melebihi batas ukuran (`413`) dan penegakan kuota `plans.max_photos`.
6. **Cron Maintenance (`cron-maintenance.test.ts`):**
   - Undangan `published` melewati `expires_at` -> `expired` (aset R2 tetap aman selama masa tenggang).
   - Undangan `expired` melewati *grace period* 30 hari -> `archived` dan file terkait di R2 terhapus.
   - Draft > 30 hari tanpa order `pending`/`paid` -> dibersihkan R2-nya & `archived`; draft baru atau dengan order `pending` tetap aman; pengujian melalui `handleScheduled()`.
   - Pembersihan baris `pending_registrations` dan `password_reset_tokens` yang melewati `expires_at`.
7. **Admin Panel (`admin.test.ts`):**
   - Penolakan `401` (tanpa login) dan `403` (`role === 'client'`) pada `/api/admin/*` dan `/admin`, serta anti-privilege-escalation pada register.
   - Admin overview, update harga paket (tanpa mengubah `amount_idr` order historis), tambah paket baru (`POST /api/admin/plans`, tolak duplikat `409`), hapus paket tak terpakai (`200`), tolak `409 PLAN_IN_USE` untuk paket yang sudah direferensikan `orders`/`invitations`, verifikasi `paidOrderCount` & `isMostPopular`.
   - CRUD `promo_codes` (create, duplikat `409`, list, update, delete tanpa memengaruhi order historis).
   - Toggle template `is_active` & `sort_order`, pencarian undangan, override CS (`slug`, `status`, `expires_at`), daftar transaksi, serta pencarian user & pengaturan Co-Branding mitra (`PATCH /api/admin/users/:id/partner` dengan penolakan URL `javascript:`/`http://`).
8. **Skema Database & Seed (`db-schema.test.ts`):**
   - Verifikasi seed awal (`plan-6m` dengan `credit_cost = 1`, `plan-12m` dengan `credit_cost = 2`, `wo-5-credits`, `wo-10-credits`, dan 6 template).
   - Verifikasi keberadaan seluruh **15 tabel** di D1 termasuk `promo_codes`, `credit_bundles`, `credit_orders`, `credit_transactions` serta kolom `plans` (`original_price_idr`, `promo_label`, `credit_cost`), `orders` (`promo_code`, `discount_idr`, `credits_used`), dan `users` (`partner_name`, `partner_url`, `can_self_cobrand`, `credit_balance`).
9. **Halaman Publik, SSR Template & Regression Guard (`public-pages.test.ts`):**
   - Render `/demo/[template]` untuk keenam template (CSS terisolasi, `/templates/shared/runtime.js`, OpenGraph, footer `Dear Cupid`).
   - Render `/u/[slug]` (`404` untuk `draft`/`archived`, `200` + XSS escaping untuk `published`, layar kadaluarsa untuk `expired` atau `expiresAt` lampau).
   - Render `/privacy`, `/terms`, dan `/login` (memuat tautan legal resmi, `Dear Cupid`, `https://dearcupid.my.id`, dan lolos anti-leak regression guard).
   - Verifikasi Showcase `/` dan `/api/public/templates` + `/api/public/plans`, **dynamic `PALING POPULER`** berdasarkan order `paid`, section **FAQ & Hubungi Admin** di `/`, tautan **Hubungi Admin** di `DashboardLayout`, serta **anti-leak copywriting regression guard** (termasuk `Fintar` & `R2`).
   - Verifikasi `themePreset`, `themeMode`, `musicUrl`, `full-foto` two-layer hero tanpa kebocoran CSS `ExpiredInvitation`, `embedMode` + `openContent` pada `/dashboard/invitations/[id]/preview`, custom 6-slot `meta.navThumbs`, 5 ikon media sosial + QRIS di seluruh 6 template, dan footer Co-Branding mitra ter-escape.
10. **Bundling & Kredit Mitra WO (`credits.test.ts`):**
   - Penolakan `401`/`403` untuk `/api/credits/*`, `/api/admin/credit-bundles*`, dan `/api/admin/users/:id/credits`.
   - Admin CRUD `credit_bundles` (`201`, duplikat `409`, `PATCH`, `DELETE`, penolakan `409 BUNDLE_IN_USE` setelah dibeli), konfigurasi `creditCost` di `plans`, serta `POST /api/admin/users/:id/credits` (menolak saldo negatif `400`).
   - Pembelian bundling kredit (`POST /api/credits/checkout`, guard metode Fintar vs E-Wallet `400 PAYMENT_METHOD_UNAVAILABLE`), webhook Fintar (`Fintar-Signature-V1`) & Tripay `PAID` menambah kredit atomik + mencatat ledger + **100% idempoten** pada webhook duplikat.
   - Penukaran kredit (`POST /api/credits/redeem`) untuk aktivasi & perpanjangan undangan (`orders.amount_idr === 0`, `credits_used === creditCost`), anti-double-counting omzet di `/api/admin/overview`, penolakan `400 INSUFFICIENT_CREDITS`, anti-IDOR `404`, paket `creditCost = null`, undangan `archived`, serta render SSR `/dashboard` bebas kebocoran istilah vendor.
   - **Self-Service Co-Branding (`PATCH /api/dashboard/partner-branding`):** Penolakan `403 COBRANDING_LOCKED` sebelum membeli paket bundling, auto-unlock `can_self_cobrand = 1` saat pembelian lunas, penolakan URL `javascript:`/`data:`/`http://`, anti-privilege-escalation (`role`/`creditBalance`), rendering ter-escape anti-XSS di `/u/[slug]`, serta pencabutan izin `canSelfCobrand = false` oleh Admin.

### C. End-to-End Tests (`tests/e2e/` — Playwright)
Harness dijalankan oleh `tests/e2e/e2e-server.mjs` + `tests/e2e/dev-vars-guard.mjs` + `tests/e2e/teardown.mjs` (mengamankan `.dev.vars` lokal, menjalankan migrasi & `seed.sql` lokal, serta menjalankan Astro dev server di port `4322` dengan provider `mock`).

Skenario aktual di `tests/e2e/full-journey.spec.ts` (4 test cases):
1. **Happy Path Lengkap:** Showcase (`/`, verifikasi keenam `thumbnail.png` tampil dengan `naturalWidth > 0`) -> Live Demo `the-wedding-times` -> `/login` (Google tombol nonaktif, Pre-Signup OTP + cek indikator kekuatan password & validasi konfirmasi password via `/api/auth/mock-outbox`) -> buat draft di `/dashboard` -> Editor (cek helper Cover & Info, Live Preview auto-content & *Preview tertahan* saat field wajib kosong, upload 1 gambar terkompresi WebP, 6-slot `navThumbs` reuse/reset, edit tanpa klik Simpan untuk menguji **auto-save before Checkout**) -> Checkout & simulasi `PAID` -> buka `/u/[slug]?to=Budi+Santoso` & kirim RSVP -> verifikasi status `Published` & data RSVP di Dashboard.
2. **Mobile Viewport (`390x844`) Responsiveness:** Memastikan tidak ada horizontal overflow pada `/`, `/login`, dan `/dashboard` serta tombol menu mobile berfungsi.
3. **Live `/u/[slug]` `full-foto` (`The Lookbook`) Full-Screen & Fixed Background:** Menguji di `1280x720`, `1440x900?tema=oat-pearl&mode=dark`, dan `390x844` (cover muat di `100dvh`, hero edge-to-edge 2 lapis, `background-attachment: fixed` pada desktop `>=1024px` dan `scroll` pada mobile).
4. **Hero Editorial Showcase Anti-Overlap Check:** Memastikan kartu Showcase Hero pada `/` di `1280x720` dan `1440x900` tidak memakai bezel tablet dan tidak ada tumpang-tindih *bounding box* antara kartu utama, kartu samping, judul, dan CTA.

---

## 3. Perintah NPM Standar & CI/CD Quality Gate

Script di `invitation-platform/package.json`:
```json
{
  "scripts": {
    "dev": "astro dev",
    "start": "astro dev",
    "build": "astro build",
    "preview": "astro preview",
    "typecheck": "astro check && tsc --noEmit",
    "lint": "eslint .",
    "test:unit": "vitest run --project unit",
    "test:integration": "vitest run --project integration",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "cf-typegen": "wrangler types",
    "db:generate": "drizzle-kit generate",
    "db:migrate:local": "wrangler d1 migrations apply DB --local",
    "db:seed:local": "wrangler d1 execute DB --local --file=./src/db/seed.sql",
    "marketing:assets": "node scripts/generate-marketing-assets.mjs"
  }
}
```

### GitHub Actions CI/CD (`.github/workflows/ci.yml`)
1. **Job `quality-gate`** (wajib pada setiap `push` dan `pull_request` ke `main`):
   1. `npm ci`
   2. `npm run typecheck`
   3. `npm run lint`
   4. `npm run test` (Unit + Integration di Workers pool)
   5. `npx playwright install --with-deps chromium`
   6. `npm run test:e2e`
   7. `npm run build`
2. **Job `deploy`** (`needs: quality-gate`, hanya pada `push` ke `refs/heads/main`):
   - Menjalankan step `cf-check` untuk memeriksa apakah `CLOUDFLARE_API_TOKEN` tersedia di GitHub Secrets (`enabled=true/false`).
   - Jika belum dikonfigurasi, deploy dilewati secara aman tanpa menggagalkan pipeline CI; jika tersedia, menjalankan `npm run build`, `npx wrangler d1 migrations apply DB --remote`, dan `npx wrangler deploy`.

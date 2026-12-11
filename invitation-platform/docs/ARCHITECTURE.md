# ARCHITECTURE.md — Kontrak Arsitektur & Keamanan Platform Undangan Digital

> **Dokumen ini adalah panduan wajib bagi AI coding agent maupun developer.**
> Setiap implementasi kode harus mematuhi keputusan arsitektur, batas modul, dan aturan keamanan di dokumen ini.

---

## 1. Tujuan & Prinsip Utama
Platform ini (**splend.id**) adalah SaaS **Undangan Digital End-to-End** yang mengotomatisasi showcase template, registrasi klien, editor undangan, pembayaran otomatis (**Tripay**), publikasi instan, manajemen tamu, RSVP/buku tamu, sistem promo/voucher, co-branding mitra, dan siklus hidup masa aktif fleksibel (default 6–12 bulan) dengan biaya infrastruktur mendekati **Rp 0/bulan** menggunakan **Cloudflare Free Tier**.

### Prinsip Non-Negotiable
1. **Multi-Tenant Dynamic Rendering (1 Aplikasi, 1 Deploy):**
   - **DILARANG** membuat build/project Cloudflare terpisah per klien.
   - Setiap undangan adalah baris data di **Cloudflare D1** (`data_json`) yang di-render secara SSR oleh komponen template sesuai `template_id` di rute `/u/[slug]`.
   - "Publish" berarti mengubah status undangan menjadi `published` (instan, 0 kuota build).
2. **Template HTML/CSS/JS Murni First-Class:**
   - Template undangan berasal dari HTML/CSS/JS murni yang dibungkus sebagai komponen `.astro` tanpa membebani halaman publik dengan bundle React, dengan shared components di `src/templates/shared/` termasuk footer branding resmi `splend.id` (`CreditBrandingFooter.astro`).
   - Semua template memakai **1 kontrak data standar** (`InvitationData` di `docs/SCHEMA.md`) sehingga klien dapat berganti template kapan saja dalam 1 klik tanpa mengetik ulang data.
3. **Payment Gateway via Adapter Pattern:**
   - Integrasi pembayaran wajib melalui antarmuka `PaymentGatewayAdapter` (`src/services/payment/types.ts`). Implementasi aktual: `TripayAdapter` (produksi/sandbox) dan `MockPaymentAdapter` (testing/lokal).
4. **Safety & Test-First:**
   - Tidak ada fitur yang dianggap selesai sebelum lolos `typecheck`, `lint`, dan rangkaian tes otomatis (`docs/TESTING_STRATEGY.md`).

---

## 2. Tech Stack & Cloudflare Bindings

| Lapisan | Teknologi | Catatan Implementasi |
| :--- | :--- | :--- |
| **Runtime & Hosting** | **Cloudflare Workers** (`@astrojs/cloudflare`) | Dikonfigurasi via `wrangler.jsonc` (`main: "src/worker.ts"`, `nodejs_compat`, `ASSETS` binding ke `./dist`). |
| **Web Framework** | **Astro 7 (SSR)** + **React 19 (Islands)** | Astro SSR untuk Showcase (`/`), Live Demo (`/demo/[template]`), halaman publik (`/u/[slug]`), dan preview (`/dashboard/invitations/[id]/preview`); React + Tailwind v4 untuk Auth, Dashboard, Editor, dan Admin Panel. |
| **Bahasa & Validasi** | **TypeScript (`strict: true`)** + **Zod v4** | Zod adalah *single source of truth* untuk validasi form, API payload, dan `data_json`. |
| **Database** | **Cloudflare D1** + **Drizzle ORM** | Binding: `DB`. Seluruh migrasi SQL dikelola di `drizzle/` (`0000`–`0005`) dan diuji di Miniflare. |
| **Object Storage** | **Cloudflare R2** | Binding: `MEDIA_BUCKET`. Menyimpan foto galeri, cover, foto mempelai, QRIS, navThumbs, & audio MP3. Kompresi gambar ke WebP dilakukan di sisi klien sebelum upload (`image-compress.ts`). |
| **Anti-Spam** | **Cloudflare Turnstile** | Wajib dipasang di endpoint publik RSVP dan endpoint auth (`register`, `login`, `forgot-password`). |
| **Scheduled Jobs** | **Cloudflare Cron Triggers** | Dijalankan harian (`0 2 * * *`) via `src/worker.ts` -> `handleScheduled()` (`src/cron/daily-maintenance.ts`). |
| **Email Transaksional** | **Resend** (`ResendEmailProvider` / `MockEmailProvider`) | Hanya untuk **OTP verifikasi email saat pendaftaran (1x)**, **Reset Password**, serta **Invoice & notifikasi pembayaran/aktivasi** (`0` email untuk login harian & Google OAuth). |
| **Payment Gateway** | **Tripay** (via `PaymentGatewayAdapter`) | Mendukung `QRIS`, `BRIVA`, `BCAVA`, `MANDIRIVA`, `BNIVA`, `OVO`, `DANA`, `SHOPEEPAY`. |
| **Observability** | **Cloudflare Workers Logs & Traces** | `observability.enabled = true`, `logs.head_sampling_rate = 1`, `traces.head_sampling_rate = 0.1` di `wrangler.jsonc`, dengan structured JSON logging. |

### Aturan Konfigurasi Cloudflare Workers
- Setiap kali menambah/mengubah binding di `wrangler.jsonc`, wajib menjalankan `npm run cf-typegen` (`wrangler types`) agar tipe `Env` tetap sinkron.
- Semua rahasia (*secrets*) wajib disimpan via `wrangler secret put` (produksi) dan `.dev.vars` (lokal, masuk `.gitignore`).
- **DILARANG KERAS** melakukan *hardcode* API key, private key, merchant code, atau session secret di dalam kode sumber.

---

## 3. Struktur Direktori Aktual

> Catatan: Direktori `invitation-platform/scripts/` saat ini tidak ada di repositori; seluruh skrip utilitas pengujian berada di `tests/e2e/` (`e2e-server.mjs`, `dev-vars-guard.mjs`, `teardown.mjs`).

```text
invitation-platform/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DEPLOY_CHECKLIST.md
│   ├── SCHEMA.md
│   ├── TASKS.md
│   └── TESTING_STRATEGY.md
├── drizzle/                              # 6 migrasi SQL D1 (0000 s.d. 0005) + meta snapshot
├── public/
│   └── templates/
│       ├── shared/runtime.js             # Runtime interaktif template (cover, countdown, musik, lightbox, RSVP)
│       └── <template-id>/                # Aset statis per template: asset/*.webp, css/*.css, svg-bank/*.svg, thumbnail.png
├── src/
│   ├── core/                             # Logika bisnis murni (tanpa I/O) -> Unit Tested
│   │   ├── pricing/
│   │   │   ├── lifecycle.ts              # Kalkulasi expires_at aktivasi/renewal & grace period 30 hari
│   │   │   ├── plans.ts                  # resolveMostPopularPlanId (dinamis dari order paid)
│   │   │   └── promo.ts                  # Validasi & kalkulasi diskon voucher (MIN_PAYABLE_AMOUNT_IDR = 10_000)
│   │   ├── schemas/
│   │   │   └── invitation.ts             # InvitationDataSchema (Zod), THEME_PRESET_IDS (12 tema), NavThumbsSchema
│   │   ├── security/
│   │   │   ├── crypto.ts                 # PBKDF2-SHA256, SHA-256, HMAC-SHA256, OTP, PKCE, timingSafeEqualStrings
│   │   │   ├── media.ts                  # Validasi magic bytes (WebP/JPEG/PNG/MP3), batas ukuran, generator R2 key
│   │   │   ├── password-policy.ts        # StrongPasswordSchema & evaluatePasswordStrength
│   │   │   ├── redirect.ts               # safeRedirectPath (anti-open-redirect)
│   │   │   └── slug.ts                   # Validator slug & reserved slugs
│   │   └── whatsapp/
│   │       └── share.ts                  # Generator link personal (?to=...) & URL wa.me
│   ├── db/
│   │   ├── client.ts                     # Inisialisasi Drizzle dari env.DB
│   │   ├── schema.ts                     # Definisi 12 tabel Drizzle ORM untuk D1
│   │   ├── seed-data.ts                  # Konstanta fallback seed plans & 6 templates
│   │   └── seed.sql                      # Seed SQL idempoten untuk D1 lokal & remote
│   ├── services/
│   │   ├── admin/admin.service.ts        # Overview, CRUD plans & promos, partner co-branding, template, override CS, orders
│   │   ├── auth/                         # cookies.ts, google.provider.ts, middleware.ts, service.ts, session.ts
│   │   ├── config/env.ts                 # Interface RuntimeSecretsAndVars & AppEnv
│   │   ├── dashboard/                    # invitations.service.ts, guests.service.ts
│   │   ├── email/                        # factory.ts, mock.provider.ts, resend.provider.ts, templates.ts, types.ts
│   │   ├── http/response.ts              # Helper jsonOk, jsonError, parseJsonBody
│   │   ├── payment/                      # types.ts, factory.ts, tripay.adapter.ts, mock.adapter.ts, payment.service.ts
│   │   ├── rsvp/rsvp.service.ts          # Submit RSVP publik, daftar ucapan, moderasi & export CSV
│   │   ├── storage/media.service.ts      # Upload/list/delete R2 + cek kuota plans.max_photos
│   │   └── turnstile/                    # verifier.ts & types.ts
│   ├── templates/
│   │   ├── registry.ts                   # TEMPLATE_IDS, TEMPLATE_REGISTRY (6 template + dummyData)
│   │   ├── Renderer.astro                # Dispatcher SSR berdasarkan templateId
│   │   ├── shared/                       # Komponen shared Astro:
│   │   │   ├── CreditBrandingFooter.astro # Footer resmi splend.id & Co-Branding mitra
│   │   │   ├── ExpiredInvitation.astro
│   │   │   ├── GiftCardsList.astro
│   │   │   ├── GiftQrisBox.astro         # Kartu QRIS + lightbox + tombol Unduh QRIS
│   │   │   ├── LightboxToast.astro       # Lightbox, toast, & pemuat runtime.js
│   │   │   ├── MusicPlayer.astro
│   │   │   ├── PreviewBanner.astro       # Pill preview & watermark draft (mendukung embedMode)
│   │   │   ├── SocialLinks.astro         # 5 ikon sosmed (Instagram, Threads, X/Twitter, TikTok, Facebook)
│   │   │   ├── TemplateHeadMeta.astro
│   │   │   ├── WishesList.astro
│   │   │   ├── helpers.ts                # resolveTemplateMedia, resolveThemeConfig, buildSocialUrl, formatter tanggal
│   │   │   └── types.ts                  # TemplateRenderProps & PublicWishItem
│   │   ├── the-wedding-times/index.astro
│   │   ├── airmail-to-forever/index.astro
│   │   ├── boarding-pass/index.astro
│   │   ├── full-foto/index.astro         # Tampilan katalog: "The Lookbook" (12 tema + Fixed BG desktop)
│   │   ├── instawedding/index.astro
│   │   └── scrapbook-v2/index.astro
│   ├── components/
│   │   ├── auth/                         # LoginForm.tsx, PasswordStrengthIndicator.tsx
│   │   ├── dashboard/                    # DashboardClient.tsx, InvitationEditor.tsx, CheckoutModal.tsx, OrderStatusClient.tsx, GuestAndRsvpManager.tsx, image-compress.ts
│   │   └── admin/                        # AdminPanelClient.tsx, AdminPlansTab.tsx, AdminPromosTab.tsx, AdminPartnersTab.tsx
│   ├── layouts/                          # AdminLayout.astro, DashboardLayout.astro
│   ├── pages/                            # index.astro, login.astro, demo/[template].astro, u/[slug].astro, dashboard/**, admin/index.astro, api/**
│   ├── cron/daily-maintenance.ts         # Auto-expire, grace-period archive + R2 cleanup, & cleanup OTP/token kadaluarsa
│   ├── middleware.ts                     # Astro middleware -> authMiddlewareHandler
│   └── worker.ts                         # Entrypoint Cloudflare Worker (fetch + scheduled)
├── tests/
│   ├── unit/                             # 9 suite Vitest (node)
│   ├── integration/                      # 9 suite Vitest + @cloudflare/vitest-pool-workers
│   └── e2e/                              # Playwright (full-journey.spec.ts, e2e-server.mjs, dev-vars-guard.mjs, teardown.mjs)
├── wrangler.jsonc
├── package.json
└── tsconfig.json
```

---

## 4. Arsitektur Editor & Live Preview (`InvitationEditor.tsx`)

1. **Debounced Live Preview & Validation Hold:**
   - Setiap perubahan pada `templateId` atau `data` memicu render SSR ke `POST /dashboard/invitations/[id]/preview` dengan debounce **350 ms** dan pembatalan request sebelumnya (`AbortController`).
   - Jika data lokal belum valid menurut `InvitationDataSchema`, pembaruan *srcDoc* ditahan dan banner indikator ramah pengguna (`Preview tertahan: ...`) ditampilkan tanpa merusak tampilan preview terakhir.
2. **Debounced Auto-Save & Revision Guard:**
   - Saat `dirty === true` dan validasi `slug` + `InvitationDataSchema` lolos, `InvitationEditor.tsx` menjalankan auto-save latar belakang **1.6 detik (`1600 ms`)** setelah user berhenti mengetik.
   - `revisionRef` mencegah respons save lama menimpa state yang baru diedit user, dan event `beforeunload` memperingatkan user jika menutup tab saat masih ada perubahan belum tersimpan.
3. **Save-Before-Checkout & Save-Before-Full-Preview:**
   - Helper `ensureSavedBeforeAction()` menunggu auto-save yang sedang berjalan atau memaksa `saveChanges()` sebelum membuka `CheckoutModal` (`handleOpenCheckout`) atau tab preview penuh (`/preview` di `handleOpenFullPreview`), memastikan invoice & tampilan publik selalu menggunakan data terbaru.
   - Switch template 1 klik (`handleOneClickTemplateSwitch`) langsung menyimpan perubahan `templateId` ke D1.
4. **Smart Cover/Content Preview & Scroll Preservation:**
   - Tab `template` dan `meta` (`COVER_DEFAULT_TABS`) default menampilkan layar Cover (`previewMode = "cover"`) kecuali user menekan toggle manual ke mode Konten (`manualContentOnCoverTab`).
   - Berpindah ke tab konten (`couple`, `events`, `gallery`, `stories`, `gifts`, `settings`) otomatis membuka `#cover-overlay`, menampilkan `#main-app`, mengaktifkan animasi scroll yang tersembunyi, dan melakukan scroll halus ke section target via `PREVIEW_SECTION_MAP`.
   - Saat konten diedit pada template yang sama dalam mode Konten, `pendingScrollRef` menyimpan posisi `scrollY` iframe sebelum *srcDoc* dimuat ulang dan memulihkannya saat `onLoad` agar posisi baca editor tidak melompat ke atas.
5. **Kustomisasi Media, Tema & Navigasi:**
   - Upload foto dikompresi di klien ke WebP (`image-compress.ts`) sebelum diupload ke R2.
   - Mendukung 12 preset warna (`THEME_PRESET_IDS`) + mode `light`/`dark`, 6 slot `meta.navThumbs` dengan pemakaian ulang aset terupload/reset otomatis, 5 platform media sosial via `SocialLinks.astro`, serta gambar + keterangan QRIS (`GiftQrisBox.astro`).
   - Template `full-foto` (**The Lookbook**) menerapkan hero dua lapis, bingkai editorial, dan `background-attachment: fixed` khusus desktop pointer halus (`@media (min-width: 1024px) and (hover: hover) and (pointer: fine)`).

---

## 5. Desain Payment Gateway, Paket Fleksibel & Promo

### 5.1 Kontrak Antarmuka (`src/services/payment/types.ts`)
Semua interaksi pembayaran di route/service **hanya boleh** memanggil `PaymentGatewayAdapter` (`createInvoice`, `verifyWebhookSignature`, `parseWebhook`). Metode yang didukung (`SUPPORTED_PAYMENT_METHODS`): `QRIS`, `BRIVA`, `BCAVA`, `MANDIRIVA`, `BNIVA`, `OVO`, `DANA`, `SHOPEEPAY`.

### 5.2 Aturan `TripayAdapter`, Paket Fleksibel & Promo
- **Endpoint Tripay:** Switch otomatis berdasarkan `env.TRIPAY_ENV` (`sandbox` -> `https://tripay.co.id/api-sandbox/...`, `production` -> `https://tripay.co.id/api/...`).
- **Create Transaction Signature:** `HMAC-SHA256(privateKey, merchantCode + merchantRef + amount)` via Web Crypto API (`crypto.subtle`).
- **Webhook Verification:** Wajib header `X-Callback-Event === "payment_status"` dan HMAC-SHA256 `X-Callback-Signature` dengan *constant-time comparison*; tolak `401` jika tidak valid.
- **Idempotency & Database Atomicity:**
  - Jika webhook untuk `orderCode` yang sudah berstatus `paid` datang kembali, kembalikan HTTP `200 { success: true, idempotent: true }` **tanpa** memperpanjang ulang `expires_at`, **tanpa** menaikkan `promo_codes.used_count`, dan **tanpa** memicu email ganda.
  - Update `invitations`, `promo_codes.used_count` (bila `orders.promo_code` terisi), dan `orders` dijalankan atomik dalam `DB.batch(...)` dengan guard `WHERE id = ? AND status = 'pending'`.
- **Integritas Harga, Paket Fleksibel & Dynamic Most Popular:**
  - Perhitungan diskon voucher (`evaluatePromoDiscount` di `src/core/pricing/promo.ts`) dan batas bawah `MIN_PAYABLE_AMOUNT_IDR = 10_000` **WAJIB 100% di sisi server** (`/api/payments/validate-promo` & `/api/payments/checkout`); nilai diskon dari klien diabaikan.
  - Admin dapat menambah, mengubah (termasuk harga coret `originalPriceIdr` & `promoLabel`), menonaktifkan, atau menghapus paket yang belum terpakai (`DELETE /api/admin/plans/:id` menolak `409 PLAN_IN_USE` jika direferensikan `orders` atau `invitations`). Perubahan harga paket tidak memengaruhi `amount_idr` pada order historis.
  - Penentuan paket `"PALING POPULER"` dihitung dinamis oleh `resolveMostPopularPlanId` (`src/core/pricing/plans.ts`) berdasarkan jumlah `orders.status = 'paid'` tertinggi di antara paket aktif (`paidCount > 0`; seri dipecahkan dengan `priceIdr` tertinggi lalu `durationMonths` tertinggi; `null` bila belum ada order `paid`). Endpoint publik `/api/public/plans` hanya mengekspos boolean `isMostPopular` tanpa membocorkan jumlah transaksi mentah.

---

## 6. Siklus Hidup Undangan & Cron Maintenance

1. **`draft`**: Baru dibuat klien. Bisa diedit & dilihat lewat *Live Preview* terautentikasi (dengan watermark draft). Tidak bisa diakses publik di `/u/[slug]` (`404`).
2. **`published`**: Aktif setelah webhook pembayaran valid (`orders.status = 'paid'`).
   - Aktivasi baru: `published_at = now`, `expires_at = now + plan.duration_months` (perhitungan kalender UTC yang aman via `addMonthsUtc`).
   - Perpanjangan (`renewal`): jika masih aktif (`expires_at > now`), diperpanjang dari `expires_at` lama; jika sudah `expired`, dihitung mulai dari `now` dan status kembali `published`.
3. **`expired`**: Cron harian (`0 2 * * *`) mengubah undangan `published` dengan `expires_at < now` menjadi `expired`. Halaman `/u/[slug]` menampilkan `ExpiredInvitation.astro` (menjaga privasi tamu & mematikan form RSVP). Pemilik masih bisa memperpanjang selama *grace period* **30 hari**.
4. **`archived`**: Setelah melewati *grace period* **30 hari** (atau `draft` > 30 hari tanpa order `pending`/`paid`), Cron menghapus aset R2 terkait dari `MEDIA_BUCKET` & `media_assets`, lalu menandai undangan sebagai `archived`.
5. **Pembersihan Auth Harian:** Pada jadwal yang sama, `runDailyMaintenance` menghapus baris `pending_registrations` dan `password_reset_tokens` yang sudah melewati `expires_at`.

---

## 7. Autentikasi, Keamanan & Mitra Co-Branding

1. **Autentikasi & Session (3 Jalur Terstandar):**
   - **Google OAuth 2.0 + PKCE (`0` email):** `GET /api/auth/google` & `/api/auth/google/callback` memakai PKCE (`S256`) + state cookie `HttpOnly`, mewajibkan `email_verified === true` dari Google sebelum menautkan/membuat akun di `users` (`role = 'client'`). Guard `isGoogleOAuthConfigured(env)` menolak kredensial kosong maupun placeholder contoh dari `.dev.vars.example` (`your-*`, `replace-with*`, `example*`, URL) dan mengarahkan aman ke `/login?error=google_not_configured`.
   - **Email + Password dengan Pre-Signup OTP 1x saat Daftar (`0` email saat login berikutnya):**
     - **Kebijakan Kekuatan Password (`src/core/security/password-policy.ts`):** `RegisterInputSchema` dan `ResetPasswordInputSchema` mewajibkan `StrongPasswordSchema` (8–128 karakter, minimal 1 huruf kecil, 1 huruf besar, dan 1 angka; UI `/login` menampilkan `PasswordStrengthIndicator.tsx` 4 segmen, checklist syarat, toggle tampil/sembunyikan password, dan validasi konfirmasi). `LoginInputSchema` tetap longgar (`min(1).max(128)`) agar akun lama tetap dapat masuk lalu diverifikasi lewat PBKDF2-SHA256 (`100.000` iterasi, salt 16-byte).
     - Tahap 1 (`POST /api/auth/register`): memvalidasi Turnstile, menolak email duplikat (`409`), menyimpan data sementara di `pending_registrations` (TTL 10 menit, OTP SHA-256 `${email}:${otpCode}`), dan mengirim **1 email OTP 6 digit** tanpa membuat `users` atau `sessions`.
     - Tahap 2 (`POST /api/auth/register/verify`): memverifikasi OTP secara *constant-time* (maks 5 percobaan salah -> `429`), memindahkan user ke `users` (`role = 'client'` hardcoded), menghapus `pending_registrations`, dan menerbitkan session cookie.
     - Login harian (`POST /api/auth/login`): memverifikasi password PBKDF2 dan langsung membuat session (**0 email terkirim**).
   - **Reset Password via Email:** `POST /api/auth/forgot-password` mengirim tautan token sekali pakai (TTL 15 menit) dengan respons generik anti-enumerasi; `POST /api/auth/reset-password` mengonsumsi token secara atomik, memperbarui `password_hash`, dan mencabut seluruh `sessions` user.
   - **Cookie Session:** `HttpOnly`, `Secure`, `SameSite=Lax`, memakai token acak 256-bit yang di-hash SHA-256 di tabel `sessions`.
2. **Anti-IDOR (Otorisasi Ketat):**
   - Setiap query read/write ke `invitations`, `guests`, `rsvps` (moderasi), `orders`, dan `media_assets` di `/api/dashboard/*` dan `/api/payments/*` **WAJIB** memfilter `WHERE user_id = currentUser.id` (kecuali role `admin`).
   - Middleware (`src/services/auth/middleware.ts`) memproteksi `/admin*` dan `/api/admin*` dengan kewajiban `user.role === 'admin'` (`401`/`403`).
3. **Mitra Co-Branding (`users.partner_name` & `users.partner_url`):**
   - Pengaturan Co-Branding hanya dapat diubah oleh admin via `PATCH /api/admin/users/:id/partner` (atau tab **Mitra Co-Branding** di `/admin`); endpoint registrasi/dashboard tidak pernah menerima field mitra atau `role` dari input user.
   - `partnerUrl` wajib berprotokol `https://` (`UpdateAdminUserPartnerInputSchema` + sanitasi di `CreditBrandingFooter.astro`).
   - Jika user pemilik undangan memiliki `partnerName`, `CreditBrandingFooter.astro` merender `"Dipersembahkan oleh <partnerName>"` (ter-escape penuh terhadap XSS) disertai `"Powered by splend.id"` dan tetap mempertahankan tautan CTA ke `https://splend.id`.
4. **Anti-XSS & Keamanan Upload Media (R2):**
   - **DILARANG** memakai `set:html` pada data input user. URL eksternal (`mapsUrl`, `coverImageUrl`, media sosial, `qrisImageUrl`, `navThumbs`, `partnerUrl`) wajib lolos sanitasi `https://`.
   - Upload media (`src/core/security/media.ts`) memeriksa **magic bytes** (`image/webp` maks 2 MB, `image/jpeg` maks 2 MB, `image/png` maks 2 MB, `audio/mpeg` maks 5 MB), menghasilkan R2 key acak `invitations/{invitationId}/{uuid}.{ext}`, dan menegakkan kuota `plans.max_photos`.
5. **Aturan Copywriting User-Facing (Anti-Leak Regression Guard):**
   - Seluruh halaman publik dan portal klien (`/`, `/login`, `/dashboard`, `/u/[slug]`, `CheckoutModal.tsx`, `OrderStatusClient.tsx`) **DILARANG** membocorkan istilah infrastruktur/vendor internal seperti `Cloudflare`, `Workers`, `D1`, `Tripay`, `Turnstile`, `WebP`, `Vogue`, maupun contoh query URL mentah seperti `?to=Nama+Tamu` atau `?to=...` pada copy UI.
   - Aturan ini dijaga oleh regression guard otomatis di `tests/integration/public-pages.test.ts`.
6. **Environment & Secrets (`src/services/config/env.ts`):**
   - `APP_BASE_URL`, `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `PAYMENT_PROVIDER`, `TRIPAY_ENV`, `TRIPAY_API_KEY`, `TRIPAY_PRIVATE_KEY`, `TRIPAY_MERCHANT_CODE`.

---

## 8. Panduan Cepat Modifikasi (Extension Guide)

Gunakan peta file berikut saat memperluas atau mengubah fitur:

| Kebutuhan Perubahan | File yang Diubah / Ditambah | Langkah Verifikasi Wajib |
| :--- | :--- | :--- |
| **Menambah / Mengedit Template Undangan** | 1. Komponen template: `src/templates/<id>/index.astro` (gunakan komponen di `src/templates/shared/`).<br>2. Aset statis: `public/templates/<id>/{css,asset,svg-bank,thumbnail.png}`.<br>3. Registrasi & dummy data: `src/templates/registry.ts` & `src/templates/Renderer.astro`.<br>4. Seed catalog: `src/db/seed.sql` & `src/db/seed-data.ts`. | Perbarui `tests/unit/template-registry.test.ts` & `tests/integration/public-pages.test.ts`; jalankan `npm run typecheck && npm run test`. |
| **Mengubah Paket Harga, Promo, atau Co-Branding** | • **Operasional:** Panel `/admin` (tab **Kelola Harga & Paket**, **Kode Voucher**, **Mitra Co-Branding**).<br>• **Aturan bisnis kode:** `src/core/pricing/plans.ts` (most popular), `src/core/pricing/promo.ts` (diskon & batas bawah `MIN_PAYABLE_AMOUNT_IDR`), `src/services/admin/admin.service.ts`, dan `src/templates/shared/CreditBrandingFooter.astro`.<br>• **Seed default:** `src/db/seed.sql` & `src/db/seed-data.ts`. | Jalankan `tests/unit/pricing.test.ts`, `tests/unit/promo.test.ts`, `tests/integration/payment-webhook.test.ts`, dan `tests/integration/admin.test.ts`. |
| **Menambah Adapter Payment Gateway / Email Baru** | • **Payment:** Implementasikan `PaymentGatewayAdapter` (`src/services/payment/types.ts`), daftarkan di `src/services/payment/factory.ts`, tambah env di `src/services/config/env.ts` & `.dev.vars.example`.<br>• **Email:** Implementasikan `EmailProvider` (`src/services/email/types.ts`), daftarkan di `src/services/email/factory.ts`, tambah template di `src/services/email/templates.ts`. | Tambahkan unit test adapter/provider baru dan uji webhook idempotency/signature. |
| **Mengubah / Menambah Thumbnail & Aset Statis Template** | Simpan thumbnail di `public/templates/<template-id>/thumbnail.png` dan aset gambar/CSS/ikon bank di `public/templates/<template-id>/` (otomatis disalin ke `./dist` saat `npm run build` dan dilayani lewat binding `ASSETS`).<br>*Catatan:* Repositori saat ini belum memiliki direktori `scripts/` ataupun script `npm run marketing:assets` di `package.json`; pembaruan thumbnail dilakukan langsung pada berkas statis di `public/templates/<id>/thumbnail.png`. | Jalankan `npm run test:e2e` (`full-journey.spec.ts` memverifikasi keenam `thumbnail.png` tampil dengan `naturalWidth > 0`). |

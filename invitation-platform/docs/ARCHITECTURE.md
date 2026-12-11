# ARCHITECTURE.md — Kontrak Arsitektur & Keamanan Platform Undangan Digital

> **Dokumen ini adalah panduan wajib bagi AI coding agent maupun developer.**
> Setiap implementasi kode harus mematuhi keputusan arsitektur, batas modul, dan aturan keamanan di dokumen ini.

---

## 1. Tujuan & Prinsip Utama
Platform ini adalah SaaS **Undangan Digital End-to-End** yang mengotomatisasi showcase template, registrasi klien, editor undangan, pembayaran otomatis (**Tripay**), publikasi instan, manajemen tamu, RSVP/buku tamu, dan siklus hidup masa aktif (6–12 bulan) dengan biaya infrastruktur mendekati **Rp 0/bulan** menggunakan **Cloudflare Free Tier**.

### Prinsip Non-Negotiable
1. **Multi-Tenant Dynamic Rendering (1 Aplikasi, 1 Deploy):**
   - **DILARANG** membuat build/project Cloudflare terpisah per klien.
   - Setiap undangan adalah baris data di **Cloudflare D1** (`data_json`) yang di-render secara SSR oleh komponen template sesuai `template_id` di rute `/u/[slug]`.
   - "Publish" berarti mengubah status undangan menjadi `published` (instan, 0 kuota build).
2. **Template HTML/CSS/JS Murni First-Class:**
   - Template undangan berasal dari HTML/CSS/JS murni yang dibungkus sebagai komponen `.astro` tanpa membebani halaman publik dengan bundle React, termasuk komponen footer branding resmi `splend.id` (`CreditBrandingFooter.astro`).
   - Semua template memakai **1 kontrak data standar** (`InvitationData` di `docs/SCHEMA.md`) sehingga klien dapat berganti template tanpa mengetik ulang data.
   - Endpoint pratinjau terautentikasi (`/dashboard/invitations/[id]/preview`) mendukung mode `embedMode` (menyembunyikan pill badge sudut kiri atas di dalam iframe editor sambil mempertahankan watermark draft), `openContent` (membuka layar Cover otomatis saat mengedit section isi undangan), dan `focusSection` (auto-scroll ke section aktif). Editor undangan (`InvitationEditor.tsx`) melakukan *debounced auto-save*, *auto-save* sebelum checkout/preview penuh, serta menahan pembaruan *srcDoc* dengan indikator validasi saat input belum valid.
3. **Payment Gateway via Adapter Pattern:**
   - Integrasi pembayaran wajib melalui antarmuka `PaymentGatewayAdapter`. Implementasi awal: `TripayAdapter` (produksi/sandbox) dan `MockPaymentAdapter` (testing/lokal).
4. **Safety & Test-First:**
   - Tidak ada fitur yang dianggap selesai sebelum lolos `typecheck`, `lint`, dan rangkaian tes otomatis (`docs/TESTING_STRATEGY.md`).

---

## 2. Tech Stack & Cloudflare Bindings

| Lapisan | Teknologi | Catatan Implementasi |
| :--- | :--- | :--- |
| **Runtime & Hosting** | **Cloudflare Workers** (`@astrojs/cloudflare`) | Gunakan `wrangler.jsonc`, `compatibility_date` terbaru, dan `nodejs_compat` bila diperlukan. |
| **Web Framework** | **Astro (SSR)** + **React (Islands)** | Astro SSR untuk Showcase, Live Demo, dan halaman publik `/u/[slug]`; React + Tailwind hanya untuk Dashboard Klien & Editor Undangan. |
| **Bahasa & Validasi** | **TypeScript (`strict: true`)** + **Zod** | Zod adalah *single source of truth* untuk validasi form, API payload, dan `data_json`. |
| **Database** | **Cloudflare D1** + **Drizzle ORM** | Binding: `DB`. Semua migrasi SQL dikelola di `drizzle/` dan diuji di Miniflare. |
| **Object Storage** | **Cloudflare R2** | Binding: `MEDIA_BUCKET`. Menyimpan foto galeri & audio latar. Kompresi gambar (WebP) dilakukan di sisi klien sebelum upload. |
| **Anti-Spam** | **Cloudflare Turnstile** | Wajib dipasang di endpoint publik: pendaftaran/login, RSVP, dan buku tamu. |
| **Scheduled Jobs** | **Cloudflare Cron Triggers** | Dijalankan harian (`0 2 * * *`) untuk auto-expire undangan, pembersihan aset R2 yatim/kadaluarsa, serta penghapusan baris `pending_registrations` & `password_reset_tokens` kadaluarsa. |
| **Email Transaksional** | **Resend** / **Brevo** (via Adapter) | Hanya untuk **OTP verifikasi email saat pendaftaran (1x)**, **Reset Password**, serta **Invoice & notifikasi pembayaran/aktivasi** (`0` email untuk login harian & Google OAuth). |
| **Payment Gateway** | **Tripay** (via `PaymentGatewayAdapter`) | Mendukung QRIS, Virtual Account, dan E-Wallet. |
| **Observability** | **Cloudflare Workers Logs & Traces** | Wajib set `observability.enabled = true` dan `observability.traces.enabled = true` di `wrangler.jsonc`, dengan structured JSON logging. |

### Aturan Konfigurasi Cloudflare Workers
- Setiap kali menambah/mengubah binding di `wrangler.jsonc`, wajib menjalankan `wrangler types` agar tipe `Env` tetap sinkron.
- Semua rahasia (*secrets*) wajib disimpan via `wrangler secret put` (produksi) dan `.dev.vars` (lokal, masuk `.gitignore`).
- **DILARANG KERAS** melakukan *hardcode* API key, private key, merchant code, atau session secret di dalam kode sumber.

---

## 3. Struktur Direktori Proyek

```text
invitation-platform/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SCHEMA.md
│   ├── TESTING_STRATEGY.md
│   └── TASKS.md
├── drizzle/                      # Migrasi SQL D1 hasil generate Drizzle
├── src/
│   ├── core/                     # Logika bisnis murni (tanpa I/O) -> 100% Unit Tested
│   │   ├── schemas/              # Zod schemas (InvitationData, API DTOs, Webhook)
│   │   ├── security/             # Sanitizer, HMAC verifier, slug validator, password policy & token helpers
│   │   ├── pricing/              # Kalkulasi harga, masa aktif, grace period, evaluasi promo/voucher & penentuan paket populer
│   │   └── whatsapp/             # Generator link personal (?to=...) & pesan WA
│   ├── db/
│   │   ├── schema.ts             # Definisi tabel Drizzle ORM untuk D1
│   │   └── client.ts             # Helper inisialisasi Drizzle dari env.DB
│   ├── services/
│   │   ├── auth/                 # Session cookie (HTTP-only, Secure, SameSite=Lax), Email+Password, Google OAuth 2.0 PKCE
│   │   ├── payment/
│   │   │   ├── types.ts          # Interface PaymentGatewayAdapter
│   │   │   ├── factory.ts        # Resolver adapter berdasarkan env.PAYMENT_PROVIDER
│   │   │   ├── tripay.adapter.ts # Implementasi Tripay (Closed Payment API + Webhook HMAC)
│   │   │   └── mock.adapter.ts   # Implementasi deterministik untuk dev & automated test
│   │   ├── storage/              # Upload/delete R2 + validasi MIME & batas ukuran
│   │   ├── email/                # Interface EmailProvider + implementasi Resend/Mock
│   │   └── turnstile/            # Verifikasi token Cloudflare Turnstile
│   ├── templates/
│   │   ├── registry.ts           # Daftar template aktif + metadata + default dummy data
│   │   └── the-wedding-times/    # Template HTML/CSS/JS murni dibungkus sebagai .astro
│   │       ├── index.astro
│   │       ├── styles.css
│   │       └── script.js
│   ├── components/
│   │   ├── showcase/             # Komponen landing page & katalog
│   │   └── dashboard/            # React Islands: Editor, Live Preview, Guest Manager, RSVP Table
│   ├── pages/
│   │   ├── index.astro           # Showcase & Katalog Template
│   │   ├── demo/[template].astro # Live Demo memakai data dummy dari registry
│   │   ├── u/[slug].astro        # Halaman Undangan Publik (SSR + OpenGraph WhatsApp)
│   │   ├── dashboard/            # Portal Klien (wajib login)
│   │   └── api/                  # REST API & Payment Webhook
│   └── cron/
│       └── daily-maintenance.ts  # Auto-expire undangan, cleanup R2, dan bersihkan pending/token kadaluarsa
├── tests/
│   ├── unit/                     # Vitest (pure logic di src/core/)
│   ├── integration/              # Vitest + @cloudflare/vitest-pool-workers (API, D1, R2, Webhook)
│   └── e2e/                      # Playwright (alur penuh browser)
├── wrangler.jsonc
├── package.json
└── tsconfig.json
```

---

## 4. Desain Payment Gateway (Tripay + Adapter Pattern)

### 4.1 Kontrak Antarmuka (`src/services/payment/types.ts`)
Semua interaksi pembayaran di route/service **hanya boleh** memanggil antarmuka ini:

```ts
export interface CreateInvoiceInput {
  orderCode: string;       // Merchant ref unik (contoh: INV-20261209-XXXX)
  amountIdr: number;
  method: string;          // Contoh: "QRIS", "BRIVA", "BCAVA"
  customerName: string;
  customerEmail: string;
  itemName: string;
  callbackUrl: string;
  returnUrl: string;
  expiredTimeUnix: number;
}

export interface CreateInvoiceResult {
  gatewayRef: string;      // Reference dari Tripay
  checkoutUrl: string;
  qrUrl?: string;
  payCode?: string;
  feeCustomerIdr: number;
  expiredAt: string;       // ISO 8601
}

export interface ParsedWebhookEvent {
  orderCode: string;
  gatewayRef: string;
  status: "paid" | "expired" | "failed";
  amountPaidIdr: number;
  paymentMethod: string;
  paidAt: string | null;
  rawPayload: string;
}

export interface PaymentGatewayAdapter {
  readonly providerName: "tripay" | "mock";
  createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult>;
  verifyWebhookSignature(rawBody: string, headers: Headers): Promise<boolean>;
  parseWebhook(rawBody: string): ParsedWebhookEvent;
}
```

### 4.2 Aturan Implementasi `TripayAdapter`
- **Endpoint:** Switch otomatis berdasarkan `env.TRIPAY_ENV` (`sandbox` -> `https://tripay.co.id/api-sandbox/...`, `production` -> `https://tripay.co.id/api/...`).
- **Create Transaction Signature:** `HMAC-SHA256(privateKey, merchantCode + merchantRef + amount)` menggunakan Web Crypto API (`crypto.subtle`) agar 100% kompatibel dengan Cloudflare Workers.
- **Webhook Verification:**
  1. Cek header `X-Callback-Event === "payment_status"`.
  2. Hitung `HMAC-SHA256(privateKey, rawBody)` dan bandingkan dengan header `X-Callback-Signature` menggunakan *constant-time comparison*.
  3. Tolak dengan HTTP `401` jika signature tidak valid.
- **Idempotency Wajib:**
  - Jika webhook untuk `orderCode` yang sudah berstatus `paid` datang kembali, kembalikan HTTP `200 { success: true, idempotent: true }` **tanpa** memperpanjang ulang `expires_at`, **tanpa** menaikkan `promo_codes.used_count`, dan **tanpa** memicu email ganda.
- **Database Atomicity:**
  - Update status `orders`, aktivasi/perpanjangan `invitations`, dan increment `promo_codes.used_count` (bila `orders.promo_code` terisi) harus dijalankan secara atomik menggunakan `DB.batch(...)` di D1.
- **Integritas Harga, Paket & Promo:**
  - Perhitungan diskon voucher (`src/core/pricing/promo.ts`) dan harga akhir (`MIN_PAYABLE_AMOUNT_IDR = 10_000`) **WAJIB 100% di sisi server**; nilai diskon/nominal dari klien diabaikan.
  - Penentuan paket `"PALING POPULER"` dihitung otomatis oleh `resolveMostPopularPlanId` (`src/core/pricing/plans.ts`) berdasarkan jumlah order `paid` tertinggi pada paket aktif (`paidCount > 0`), bukan hardcode ID/durasi paket; endpoint publik hanya mengekspos boolean `isMostPopular` tanpa membocorkan jumlah transaksi mentah.
  - Penghapusan paket (`DELETE /api/admin/plans/:id`) ditolak dengan `409 PLAN_IN_USE` bila `plan_id` sudah direferensikan oleh `orders` atau `invitations`.

---

## 5. Siklus Hidup Undangan (Model Sekali Bayar 6–12 Bulan)

1. **`draft`**: Baru dibuat klien. Bisa diedit & dilihat lewat *Live Preview* terautentikasi (dengan watermark). Tidak bisa diakses publik di `/u/[slug]`.
2. **`published`**: Aktif setelah webhook pembayaran valid (`orders.status = 'paid'`).
   - Aktivasi baru: `published_at = now`, `expires_at = now + plan.duration_months`.
   - Perpanjangan (`renewal`): jika masih aktif, `expires_at = current_expires_at + plan.duration_months`; jika sudah `expired`, `expires_at = now + plan.duration_months` dan status kembali `published`.
3. **`expired`**: Cron harian mengubah undangan dengan `expires_at < now` menjadi `expired`. Halaman `/u/[slug]` menampilkan pesan bahwa masa aktif berakhir (tetap menjaga privasi tamu & mematikan form RSVP). Pemilik masih bisa memperpanjang selama *grace period* (**30 hari**).
4. **`archived`**: Setelah melewati *grace period* 30 hari (atau draft tidak dibayar > 30 hari), Cron menghapus aset media di R2 yang tercatat di `media_assets` dan menandai undangan sebagai `archived` agar kuota R2 Free Tier tetap terjaga.

---

## 6. Aturan Keamanan Wajib (Security Checklist)

1. **Autentikasi & Session (3 Jalur Terstandar):**
   - **Google OAuth 2.0 + PKCE (`0` email):** `GET /api/auth/google` & `/api/auth/google/callback` memakai PKCE (`S256`) + state cookie `HttpOnly`, mewajibkan `email_verified === true` dari Google sebelum menautkan/membuat akun di `users`. Guard `isGoogleOAuthConfigured(env)` menolak kredensial kosong maupun placeholder contoh dari `.dev.vars.example` (`your-*`, `replace-with*`, `example*`) dan mengarahkan aman ke `/login?error=google_not_configured`.
   - **Email + Password dengan Pre-Signup OTP 1x saat Daftar (`0` email saat login berikutnya):**
     - **Kebijakan Kekuatan Password (`src/core/security/password-policy.ts`):** `RegisterInputSchema` dan `ResetPasswordInputSchema` mewajibkan `StrongPasswordSchema` (panjang 8–128 karakter, minimal 1 huruf kecil, 1 huruf besar, dan 1 angka; UI `/login` juga menampilkan meter bar real-time 4 segmen, checklist syarat, toggle tampil/sembunyikan password, dan validasi konfirmasi). `LoginInputSchema` tetap longgar (`min(1).max(128)`) agar akun lama tetap dapat masuk lalu diverifikasi lewat PBKDF2.
     - Tahap 1 (`POST /api/auth/register`): memvalidasi Turnstile, memastikan email belum terdaftar di `users`, melakukan hashing password PBKDF2-SHA256, menyimpan sementara di `pending_registrations` (TTL 10 menit, OTP SHA-256 `${email}:${otpCode}`), dan mengirim **1 email OTP 6 digit** sebelum akun resmi dibuat di `users`.
     - Tahap 2 (`POST /api/auth/register/verify`): memverifikasi OTP secara *constant-time* (maks 5 percobaan salah -> `429`), memindahkan user ke tabel `users` (`role = 'client'` hardcoded), menghapus `pending_registrations`, dan menerbitkan session cookie.
     - Login harian (`POST /api/auth/login`): memverifikasi password PBKDF2 dan langsung membuat session (**0 email terkirim**).
   - **Reset Password via Email:** `POST /api/auth/forgot-password` mengirim tautan token sekali pakai (TTL 15 menit) dengan respons generik anti-enumerasi; `POST /api/auth/reset-password` mengonsumsi token secara atomik, memperbarui `password_hash`, dan mencabut seluruh session lama.
   - **Cookie Session:** Wajib `HttpOnly`, `Secure`, `SameSite=Lax`, memakai token acak 256-bit yang di-hash SHA-256 di tabel `sessions`.
   - **Pembersihan Cron Harian:** `runDailyMaintenance` (`0 2 * * *`) membersihkan baris `pending_registrations` dan `password_reset_tokens` yang telah melewati `expires_at` agar D1 tetap higienis.
2. **Anti-IDOR (Otorisasi Ketat):**
   - Setiap query read/write ke `invitations`, `guests`, `rsvps` (moderasi), `orders`, dan `media_assets` di endpoint `/api/dashboard/*` **WAJIB** memfilter `WHERE user_id = currentUser.id` (kecuali role `admin`).
3. **Anti-XSS & Sanitasi:**
   - Semua input teks dari klien dan ucapan tamu di-escape secara default oleh Astro.
   - **DILARANG** memakai `set:html` pada data input user.
   - Validasi URL (Google Maps, Instagram, link kado, `partner_url` Co-Branding) hanya boleh menerima protokol `https://` (tolak `javascript:` dan `data:`).
   - Pengaturan Co-Branding (`users.partner_name` & `users.partner_url`) hanya boleh diubah lewat `PATCH /api/admin/users/:id/partner` (`role === 'admin'`); endpoint auth/register/dashboard mengabaikan field mitra untuk mencegah privilege escalation, dan `CreditBrandingFooter.astro` merender `partnerName` secara ter-escape serta selalu menjaga branding & CTA `splend.id`.
4. **Keamanan Upload Media (R2):**
   - Validasi di server: hanya terima `image/webp`, `image/jpeg`, `image/png` (maks 2 MB/foto) dan `audio/mpeg` (maks 5 MB/audio).
   - Validasi *magic bytes* file, bukan hanya `Content-Type` header.
   - Nama key R2 wajib digenerate acak (`invitations/{invitationId}/{uuid}.{ext}`), tidak pernah memakai nama file asli dari user.
   - Batasi jumlah file sesuai kuota paket (`plans.max_photos`).
5. **Proteksi Bot & Abuse:**
   - Endpoint publik `POST /api/public/invitations/:slug/rsvp` dan endpoint auth wajib memverifikasi token **Cloudflare Turnstile**.
   - Terapkan panjang maksimal teks (ucapan maks 500 karakter, nama maks 100 karakter).
6. **Environment & Secrets:**
   - Variabel lingkungan yang dibutuhkan:
     - `SESSION_SECRET`
     - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
     - `PAYMENT_PROVIDER` (`"tripay"` | `"mock"`)
     - `TRIPAY_ENV` (`"sandbox"` | `"production"`)
     - `TRIPAY_API_KEY`, `TRIPAY_PRIVATE_KEY`, `TRIPAY_MERCHANT_CODE`
     - `TURNSTILE_SECRET_KEY`, `PUBLIC_TURNSTILE_SITE_KEY`
     - `EMAIL_PROVIDER` (`"resend"` | `"mock"`), `RESEND_API_KEY`, `EMAIL_FROM`
     - `APP_BASE_URL`

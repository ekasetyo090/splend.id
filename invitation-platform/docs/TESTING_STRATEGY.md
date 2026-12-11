# TESTING_STRATEGY.md — Strategi Pengujian & Jaminan Keamanan Kode

> **Aturan Mutlak:** Tidak ada perubahan fitur yang dianggap selesai sebelum seluruh lapisan tes yang relevan ditulis dan lolos 100%.

---

## 1. Piramida & Tooling Pengujian

| Lapisan | Tool | Target | Kapan Dijalankan |
| :--- | :--- | :--- | :--- |
| **1. Static Check** | `tsc --noEmit` + ESLint | Type safety strict & kualitas kode | Setiap selesai 1 tugas |
| **2. Unit Test** | **Vitest** | `src/core/**` & helper murni | Setiap selesai 1 tugas |
| **3. Integration Test** | **Vitest** + `@cloudflare/vitest-pool-workers` | API endpoints, D1 queries, R2 upload, Webhook, Auth/IDOR, Cron | Setiap selesai 1 milestone/endpoint |
| **4. E2E Test** | **Playwright** | Alur penuh user & tamu di browser nyata | Sebelum rilis / selesai Fase 2, 3, 4 |

---

## 2. Daftar Wajib Skenario Pengujian

### A. Unit Tests (`tests/unit/`)
1. **Validasi Skema Zod (`invitation-data.test.ts`):**
   - Menerima payload `InvitationData` valid.
   - Menolak URL `javascript:alert(1)` atau `http://` di `mapsUrl`, `coverImageUrl`, `gallery`.
   - Menolak jumlah foto melebihi batas maksimum dan teks melebihi batas karakter.
2. **Validasi Slug (`slug.test.ts`):**
   - Menerima `andi-siti-2026`.
   - Menolak huruf besar, spasi, karakter spesial, terlalu pendek (<3), dan *reserved slugs* (`admin`, `api`, `dashboard`, `demo`, `login`).
3. **Logika Harga, Masa Aktif & Promo (`pricing.test.ts`, `promo.test.ts`):**
   - Kalkulasi `expires_at` untuk aktivasi paket 6 bulan dan 12 bulan.
   - Kalkulasi `renewal` ketika undangan masih aktif (menambah dari `expires_at` lama, bukan dari `now`).
   - Kalkulasi `renewal` ketika undangan sudah `expired` (menambah dari `now`).
   - Evaluasi diskon voucher (`evaluatePromoDiscount`): diskon `%`, `%` dengan batas `maxDiscountIdr`, diskon `fixed`, batas bawah `MIN_PAYABLE_AMOUNT_IDR = 10_000`, serta penolakan voucher nonaktif, belum mulai, kadaluarsa, kuota habis, dan di bawah `minOrderIdr`.
   - Penentuan paket populer (`resolveMostPopularPlanId`): `0` transaksi `paid` -> `null`, paket aktif terbanyak terpilih, seri -> pilih `priceIdr` lalu `durationMonths` tertinggi, serta mengabaikan paket nonaktif (`isActive = 0`).
4. **Tripay Adapter (`tripay-adapter.test.ts`):**
   - Verifikasi generasi signature HMAC-SHA256 saat `createInvoice` sesuai spesifikasi Tripay.
   - Verifikasi `verifyWebhookSignature` mengembalikan `true` untuk signature valid dan `false` untuk body yang dimodifikasi 1 byte saja atau header `X-Callback-Event` salah.
   - Parsing status Tripay (`PAID` -> `paid`, `EXPIRED` -> `expired`, `FAILED` -> `failed`).
5. **WhatsApp Generator (`whatsapp.test.ts`):**
   - URL encoding nama tamu dengan spasi & simbol (`Budi & Keluarga` -> `?to=Budi%20%26%20Keluarga`).
   - Normalisasi nomor telepon (`0812...` -> `62812...`).
6. **Keamanan Auth & Kriptografi (`security-auth.test.ts`):**
   - Hashing & verifikasi password PBKDF2-SHA256 (`pbkdf2_sha256$100000$<salt>$<hash>`), salt acak per user, serta penolakan format hash rusak/password salah.
   - Kebijakan & evaluasi kekuatan password (`StrongPasswordSchema` & `evaluatePasswordStrength`): menolak `<8` karakter, tanpa huruf besar, tanpa huruf kecil, atau tanpa angka; menerima kombinasi valid & menaikkan skor menjadi `Sangat Kuat` (`score = 4`) dengan simbol.
   - Guard kredensial Google OAuth (`isGoogleOAuthConfigured`): menolak string kosong dan placeholder `.dev.vars.example` (`your-*`, `replace-with*`, `example*`), serta menerima kredensial non-placeholder.
   - Generator OTP 6 digit (`generateOtpCode`) seragam dan selalu berformat `/^\d{6}$/`.
   - Generator PKCE (`generateCodeVerifier`, `computeCodeChallengeS256`) sesuai RFC 7636.
   - Validasi `safeRedirectPath`: menerima path relatif aman (`/dashboard...`), menolak `//evil.com`, URL eksternal, dan karakter kontrol.

### B. Integration Tests (`tests/integration/` — Cloudflare Workers + D1 + R2)
Setiap file tes menggunakan database D1 & R2 terisolasi (via Miniflare / `@cloudflare/vitest-pool-workers`) dan menjalankan migrasi Drizzle sebelum tes dimulai.

1. **Auth & Session (`auth.test.ts`):**
   - Tahap Pre-Signup OTP (`POST /api/auth/register`): mengembalikan `200`, mengirim tepat **1 email OTP 6 digit**, menyimpan data sementara di `pending_registrations`, **belum** membuat baris di `users`, dan login sebelum verifikasi ditolak (`401`).
   - Verifikasi OTP (`POST /api/auth/register/verify`): OTP salah menambah `attempts` dan mengembalikan `400`; salah > 5 kali ditolak `429`; OTP kadaluarsa ditolak `400`.
   - Verifikasi OTP benar (`POST /api/auth/register/verify`): memindahkan user ke `users`, menghapus `pending_registrations`, mengembalikan `201`, set cookie `HttpOnly; Secure; SameSite=Lax`, dan `GET /api/auth/me` sukses (`200`).
   - Registrasi email duplikat (sudah di `users`) -> ditolak (`409`).
   - Login password benar (`POST /api/auth/login`) -> sukses (`200`, **0 email baru terkirim**); email tidak terdaftar atau password salah -> `401` generik (anti-user-enumeration); akun lama dengan password non-kompleks tetap bisa login.
   - Kebijakan password kuat pada `POST /api/auth/register` dan `POST /api/auth/reset-password`: menolak password lemah (`"password123"`, `"PASSWORD123"`, `"Password"`, `"Ab1"`) dengan `400 VALIDATION_ERROR`.
   - Verifikasi Turnstile gagal pada `register`, `login`, dan `forgot-password` -> ditolak (`403`).
   - Lupa Password (`forgot-password`) -> `200 OK` generik untuk email tak terdaftar (0 email) & kirim link reset untuk user terdaftar; Reset Password (`reset-password`) -> update password, konsumsi token atomik, dan **revoke seluruh session lama** user.
   - Google OAuth (`GET /api/auth/google` & `/api/auth/google/callback`): `0` email terkirim, placeholder `GOOGLE_CLIENT_ID` redirect aman ke `/login?error=google_not_configured`, state mismatch (`400`), user baru (`auth_provider = 'google'`), dan account linking aman ketika `email_verified === true` tanpa menimpa `role` atau `password_hash`.
   - Anti-privilege escalation: injeksi `role: "admin"` saat register diabaikan (`role` tetap `'client'`).
   - Logout -> cookie lama tidak bisa dipakai lagi (`401`).
2. **Anti-IDOR & Otorisasi (`authorization-idor.test.ts`):**
   - User A membuat undangan `invA`.
   - User B mencoba `GET`, `PATCH`, `DELETE` ke `/api/dashboard/invitations/invA` -> **wajib `403` atau `404`**.
   - User B mencoba menambah tamu, upload media, atau memoderasi RSVP milik `invA` -> **wajib ditolak**.
   - User B mencoba melihat order milik User A -> **wajib ditolak**.
3. **Alur Pembayaran & Webhook Tripay (`payment-webhook.test.ts`):**
   - Checkout membuat order `pending` di D1.
   - Webhook dengan signature palsu -> ditolak (`401`), status order tetap `pending`, undangan tetap `draft`.
   - Webhook valid (`PAID`) -> order menjadi `paid`, undangan berubah menjadi `published`, `expires_at` terisi tepat 6/12 bulan.
   - **Promo & Voucher Checkout (`POST /api/payments/validate-promo` & `checkout`):** validasi diskon server-side (mengabaikan nominal palsu dari klien), menyimpan `promo_code` & `discount_idr`, menolak voucher kadaluarsa/kuota habis/nonaktif (`400`), menaikkan `used_count` tepat 1 kali pada webhook `PAID`, dan **tidak** menambah `used_count` pada webhook duplikat.
   - **Idempotency Test:** Mengirim ulang webhook `PAID` yang sama 2 kali -> tetap `200`, `expires_at` **TIDAK** bertambah menjadi 12/24 bulan.
   - Webhook `EXPIRED` -> order menjadi `expired`, undangan tetap `draft`.
4. **Halaman Publik & RSVP (`public-rsvp.test.ts`):**
   - Mengakses `/u/[slug]` saat status `draft` -> mengembalikan `404` (tidak bocor ke publik).
   - Mengakses `/u/[slug]` saat status `published` -> mengembalikan `200`, merender nama mempelai, dan memuat tag OpenGraph (`og:title`, `og:image`).
   - Mengakses `/u/[slug]` saat status `expired` -> menampilkan halaman kadaluarsa, dan `POST /api/public/invitations/:slug/rsvp` ditolak (`403`/`410`).
   - Input ucapan mengandung `<script>alert(1)</script>` -> tersimpan aman dan di-render ter-escape (tidak ada tag `<script>` mentah di HTML respons).
   - RSVP tanpa token Turnstile valid -> ditolak (`400`/`403`).
5. **Upload Media R2 (`media-upload.test.ts`):**
   - Upload WebP/JPEG valid -> tersimpan di R2 & tercatat di `media_assets`.
   - Upload file `.exe` / `.html` yang disamarkan header-nya sebagai `image/png` (cek *magic bytes*) -> ditolak (`400`).
   - Upload melebihi batas ukuran atau `plans.max_photos` -> ditolak (`400`/`413`).
   - Hapus aset -> hilang dari R2 dan `media_assets`.
6. **Cron Maintenance (`cron-maintenance.test.ts`):**
   - Undangan `published` dengan `expires_at` di masa lalu -> berubah menjadi `expired`.
   - Undangan `expired` melewati *grace period* 30 hari -> berubah menjadi `archived` dan file terkait di R2 terhapus.
   - Draft yang tidak dibayar > 30 hari -> aset R2 dibersihkan.
   - Baris `pending_registrations` dan `password_reset_tokens` yang melewati `expires_at` -> terhapus bersih dari D1.
7. **Admin Panel, Paket, Voucher & Co-Branding Mitra (`admin.test.ts`, `public-pages.test.ts` & `db-schema.test.ts`):**
   - Verifikasi 12 tabel di D1 (termasuk `promo_codes`) beserta kolom promo di `plans` (`original_price_idr`, `promo_label`), `orders` (`promo_code`, `discount_idr`), serta kolom Co-Branding di `users` (`partner_name`, `partner_url`).
   - Penolakan `401` (tanpa login) dan `403` (`role === 'client'`) ke `/api/admin/promos`, `/api/admin/users*`, dan seluruh endpoint `/api/admin/*`.
   - Admin update `plans` (`originalPriceIdr > priceIdr`, `promoLabel`), tambah paket baru (`POST /api/admin/plans`, tolak duplikat `409`), hapus paket tak terpakai (`200`), penolakan `409 PLAN_IN_USE` untuk paket yang sudah dipakai `orders`/`invitations`, verifikasi `isMostPopular` dinamis di `/api/public/plans` & `/`, serta CRUD `promo_codes` (tolak duplikat `409`, tanpa memengaruhi order historis).
   - Admin mengelola Co-Branding mitra (`GET /api/admin/users`, `PATCH /api/admin/users/:id/partner`, menolak URL `javascript:`/`http://`, menonaktifkan dengan `null`), anti-privilege-escalation saat registrasi, serta verifikasi `/u/[slug]` merender footer Co-Branding ter-escape dengan CTA `https://splend.id` untuk akun mitra dan footer standar untuk klien biasa.

### C. End-to-End Tests (`tests/e2e/` — Playwright)
Menjalankan server lokal (`wrangler dev` / Astro dev dengan `PAYMENT_PROVIDER=mock`, `EMAIL_PROVIDER=mock`, dan Turnstile test key):
1. **Happy Path Lengkap (`full-journey.spec.ts`):**
   - Pengunjung membuka Showcase (`/`) -> klik Live Demo `the-wedding-times` -> klik "Gunakan Template".
   - Daftar menggunakan Email + Password kuat di `/login` (memverifikasi indikator kekuatan password & validasi konfirmasi password, serta tombol Google nonaktif saat belum dikonfigurasi) -> baca kode OTP 6 digit dari `/api/auth/mock-outbox` -> verifikasi OTP -> masuk ke `/dashboard`.
   - Mengisi Editor Undangan (nama mempelai, acara, upload 1 gambar, cek Live Preview berubah).
   - Klik "Aktifkan Paket 6 Bulan" -> simulasi pembayaran sukses via `MockPaymentAdapter` -> status berubah menjadi `Published`.
   - Buka halaman undangan publik `/u/[slug]?to=Budi+Santoso` -> memastikan teks "Budi Santoso" tampil -> isi form RSVP & ucapan -> kembali ke Dashboard Klien dan verifikasi RSVP muncul di tabel.

---

## 3. Perintah NPM Standar & CI/CD Quality Gate

`package.json` wajib menyediakan script berikut:
```json
{
  "scripts": {
    "typecheck": "astro check && tsc --noEmit",
    "lint": "eslint .",
    "test:unit": "vitest run --project unit",
    "test:integration": "vitest run --project integration",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "build": "astro build"
  }
}
```

### GitHub Actions CI (`.github/workflows/ci.yml`)
Setiap `push` dan `pull_request` ke `main` wajib menjalankan urutan:
1. `npm ci`
2. `npm run typecheck`
3. `npm run lint`
4. `npm run test` (Unit + Integration di Workers pool)
5. `npm run build`
6. Deploy ke Cloudflare Workers **hanya** berjalan jika langkah 1–5 seluruhnya lulus (hijau).

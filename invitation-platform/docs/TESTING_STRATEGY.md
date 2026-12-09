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
3. **Logika Harga & Masa Aktif (`pricing.test.ts`):**
   - Kalkulasi `expires_at` untuk aktivasi paket 6 bulan dan 12 bulan.
   - Kalkulasi `renewal` ketika undangan masih aktif (menambah dari `expires_at` lama, bukan dari `now`).
   - Kalkulasi `renewal` ketika undangan sudah `expired` (menambah dari `now`).
4. **Tripay Adapter (`tripay-adapter.test.ts`):**
   - Verifikasi generasi signature HMAC-SHA256 saat `createInvoice` sesuai spesifikasi Tripay.
   - Verifikasi `verifyWebhookSignature` mengembalikan `true` untuk signature valid dan `false` untuk body yang dimodifikasi 1 byte saja atau header `X-Callback-Event` salah.
   - Parsing status Tripay (`PAID` -> `paid`, `EXPIRED` -> `expired`, `FAILED` -> `failed`).
5. **WhatsApp Generator (`whatsapp.test.ts`):**
   - URL encoding nama tamu dengan spasi & simbol (`Budi & Keluarga` -> `?to=Budi%20%26%20Keluarga`).
   - Normalisasi nomor telepon (`0812...` -> `62812...`).

### B. Integration Tests (`tests/integration/` — Cloudflare Workers + D1 + R2)
Setiap file tes menggunakan database D1 & R2 terisolasi (via Miniflare / `@cloudflare/vitest-pool-workers`) dan menjalankan migrasi Drizzle sebelum tes dimulai.

1. **Auth & Session (`auth.test.ts`):**
   - Request OTP -> verifikasi OTP benar -> mendapat cookie `HttpOnly` -> `GET /api/auth/me` sukses (`200`).
   - OTP salah > 5 kali -> ditolak (`429`/`400`).
   - OTP kadaluarsa -> ditolak.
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

### C. End-to-End Tests (`tests/e2e/` — Playwright)
Menjalankan server lokal (`wrangler dev` / Astro dev dengan `PAYMENT_PROVIDER=mock`, `EMAIL_PROVIDER=mock`, dan Turnstile test key):
1. **Happy Path Lengkap (`full-journey.spec.ts`):**
   - Pengunjung membuka Showcase (`/`) -> klik Live Demo `the-wedding-times` -> klik "Gunakan Template".
   - Login dengan Email OTP (membaca OTP dari mock email store/endpoint dev).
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

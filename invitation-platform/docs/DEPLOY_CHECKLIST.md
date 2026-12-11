# DEPLOY_CHECKLIST.md — Panduan Konfigurasi & Go-Live Cloudflare Workers + Tripay

Dokumen ini berisi langkah exact untuk menyiapkan infrastruktur **Cloudflare D1**, **Cloudflare R2**, seluruh **Wrangler Secrets**, verifikasi **Tripay Sandbox -> Production**, serta pengecekan **Cloudflare Workers Logs & Traces** sebelum aplikasi dibuka untuk publik.

---

## Prasyarat Lokal
Pastikan Anda berada di direktori `invitation-platform/`, sudah login ke akun Cloudflare via Wrangler, dan seluruh quality gate lulus:

```bash
cd invitation-platform
npx wrangler login
npx wrangler whoami

npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run build
```

---

## 1. Membuat Resource Cloudflare D1 & R2

### 1.1 Buat Database Cloudflare D1 (`invitation-platform-db`)
**Via CLI:**
```bash
npx wrangler d1 create invitation-platform-db
```
> Atau via **Cloudflare Dashboard**: **Workers & Pages** → **D1 SQL Database** → **Create** → Nama: `invitation-platform-db`.

Salin `database_id` (UUID) yang muncul, lalu perbarui field `database_id` di `wrangler.jsonc` (menggantikan placeholder `00000000-0000-0000-0000-000000000000`):
```jsonc
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "invitation-platform-db",
      "database_id": "<ISI_DATABASE_ID_ASLI_DARI_CLOUDFLARE>",
      "migrations_dir": "drizzle"
    }
  ],
```

Jalankan seluruh migrasi skema Drizzle (`drizzle/0000_organic_maximus.sql` s.d. `0005_good_stryfe.sql` — total 12 tabel) & seed data awal (`src/db/seed.sql` — 2 paket awal & 6 template termasuk `full-foto` / `The Lookbook`) ke **D1 Remote (Production)**:
```bash
npx wrangler d1 migrations apply DB --remote
npx wrangler d1 execute DB --remote --file=./src/db/seed.sql
```

Verifikasi tabel, migrasi & seed di D1 Remote:
```bash
npx wrangler d1 execute DB --remote --command="SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
npx wrangler d1 execute DB --remote --command="SELECT id, name, price_idr, original_price_idr, promo_label, duration_months FROM plans;"
npx wrangler d1 execute DB --remote --command="SELECT id, name, is_active, sort_order FROM templates ORDER BY sort_order;"
```

### 1.2 Buat Bucket Cloudflare R2 (`invitation-platform-media`)
**Via CLI:**
```bash
npx wrangler r2 bucket create invitation-platform-media
```
> Atau via **Cloudflare Dashboard**: **R2 Object Storage** → **Create bucket** → Nama: `invitation-platform-media` (Location: Automatic / APAC).

Verifikasi binding di `wrangler.jsonc`:
```jsonc
  "r2_buckets": [
    {
      "binding": "MEDIA_BUCKET",
      "bucket_name": "invitation-platform-media"
    }
  ],
```

Setelah mengubah `wrangler.jsonc`, sinkronkan tipe `Env`:
```bash
npm run cf-typegen
```

---

## 2. Konfigurasi Cloudflare Turnstile, Google OAuth 2.0 & Email (Resend)

1. **Cloudflare Turnstile:**
   - Buka **Cloudflare Dashboard** → **Turnstile** → **Add widget**.
   - Masukkan hostname produksi `splend.id` (dan subdomain terkait bila perlu) dengan mode **Managed**.
   - Catat **Site Key** (`PUBLIC_TURNSTILE_SITE_KEY`) dan **Secret Key** (`TURNSTILE_SECRET_KEY`).
2. **Google Cloud OAuth 2.0 (Login dengan Google):**
   - Buka **Google Cloud Console** → **APIs & Services** → **OAuth consent screen** (konfigurasikan tipe *External*, nama aplikasi `splend.id`, domain terverifikasi `splend.id`, dan scope `openid`, `email`, `profile`).
   - Buka **APIs & Services** → **Credentials** → **Create Credentials** → **OAuth client ID** → pilih **Web application**.
   - Pada **Authorized JavaScript origins**, tambahkan `https://splend.id` (dan `http://localhost:4321` untuk pengujian lokal jika perlu).
   - Pada **Authorized redirect URIs**, wajib tambahkan:
     ```text
     https://splend.id/api/auth/google/callback
     ```
     (Tambahkan `http://localhost:4321/api/auth/google/callback` jika menguji Google OAuth di lokal.)
   - Salin **Client ID** (`GOOGLE_CLIENT_ID`) dan **Client Secret** (`GOOGLE_CLIENT_SECRET`).
3. **Resend (Email Transaksional OTP Pendaftaran, Reset Password & Invoice):**
   - Buka **Resend Dashboard** → **Domains** → tambahkan & verifikasi DNS (`DKIM` + `SPF`) untuk domain `splend.id` (alamat pengirim: `no-reply@splend.id`).
   - Buat **API Key** (`RESEND_API_KEY`) dengan izin *Sending access*.
   - Email Resend dipakai untuk **OTP verifikasi email saat pendaftaran Email + Password (1x)**, **Reset Password**, dan **Konfirmasi Pembayaran/Invoice**. Login harian via Email + Password dan login/daftar via Google OAuth (yang sudah memverifikasi `email_verified === true`) tetap mengirim **0 email**.

---

## 3. Mengisi Seluruh `wrangler secret put`

> **PENTING:** Jangan pernah menyimpan secret di `wrangler.jsonc`, `.env`, atau kode sumber. Seluruh variabel sensitif wajib dipasang lewat `wrangler secret put`.

### Tahap A — Set Secrets Inti & Staging/Sandbox Tripay

Jalankan satu per satu dari direktori `invitation-platform/`:

```bash
# 1. URL & Session
npx wrangler secret put APP_BASE_URL
# Isi: https://splend.id (atau URL *.workers.dev saat uji Sandbox)

npx wrangler secret put SESSION_SECRET
# Isi: string acak >= 32 karakter (contoh generate: openssl rand -hex 32)

# 1b. Google OAuth 2.0
npx wrangler secret put GOOGLE_CLIENT_ID
# Isi: <Google OAuth Client ID dari Google Cloud Console>

npx wrangler secret put GOOGLE_CLIENT_SECRET
# Isi: <Google OAuth Client Secret dari Google Cloud Console>

# 2. Email Transaksional (Resend — OTP Pendaftaran 1x, Reset Password & Invoice)
npx wrangler secret put EMAIL_PROVIDER
# Isi: resend

npx wrangler secret put RESEND_API_KEY
# Isi: re_xxxxxxxxxxxxxxxxxxxxxxxxxxxxx

npx wrangler secret put EMAIL_FROM
# Isi: splend.id <no-reply@splend.id>

# 3. Cloudflare Turnstile
npx wrangler secret put PUBLIC_TURNSTILE_SITE_KEY
# Isi: <Turnstile Site Key produksi/staging>

npx wrangler secret put TURNSTILE_SECRET_KEY
# Isi: <Turnstile Secret Key produksi/staging>

# 4. Payment Gateway — MULAI DENGAN TRIPAY SANDBOX
npx wrangler secret put PAYMENT_PROVIDER
# Isi: tripay

npx wrangler secret put TRIPAY_ENV
# Isi: sandbox

npx wrangler secret put TRIPAY_MERCHANT_CODE
# Isi: <Merchant Code Sandbox dari dashboard Tripay Sandbox>

npx wrangler secret put TRIPAY_API_KEY
# Isi: <DEV-... API Key Sandbox Tripay>

npx wrangler secret put TRIPAY_PRIVATE_KEY
# Isi: <Private Key Sandbox Tripay>
```

Deploy perdana untuk mengaktifkan Worker & URL callback publik:
```bash
npm run build
npx wrangler deploy
```

### Tahap B — Menetapkan Akun Admin Produksi (`/admin`)

Demi mencegah *privilege escalation*, seluruh pendaftaran baru otomatis diberi `role = 'client'`. Untuk mengangkat akun pengelola menjadi administrator:

1. Daftarkan/login akun pengelola terlebih dahulu di `https://splend.id/login` (via Email+Password atau Google OAuth).
2. Jalankan perintah SQL ke D1 Remote untuk mengubah `role` menjadi `'admin'`:
   ```bash
   npx wrangler d1 execute DB --remote --command="UPDATE users SET role = 'admin', updated_at = datetime('now') WHERE email = 'admin@splend.id';"
   ```
3. Verifikasi hasilnya:
   ```bash
   npx wrangler d1 execute DB --remote --command="SELECT id, email, role FROM users WHERE role = 'admin';"
   ```
4. Buka `https://splend.id/admin` untuk mengelola paket harga, kode voucher, mitra co-branding, template, override CS, dan transaksi.

---

## 4. Verifikasi Webhook Tripay Sandbox (Sebelum Go-Live)

1. **Konfigurasi Callback URL di Tripay Sandbox Dashboard:**
   - Login ke **Tripay Sandbox** (`https://tripay.co.id/simulator` / Merchant Sandbox).
   - Buka **Merchant** → **Pengaturan / Edit Merchant**.
   - Isi **Callback URL** dengan:
     ```text
     https://splend.id/api/payments/webhooks/tripay
     ```
     (Atau `https://<SUBDOMAIN_WORKER>.workers.dev/api/payments/webhooks/tripay` jika menguji sebelum custom domain `splend.id` diarahkan.)
   - Pastikan metode pembayaran yang diuji aktif di akun merchant (`QRIS`, `BRIVA`, `BCAVA`, `MANDIRIVA`, `BNIVA`, `SHOPEEPAY`, `DANA`, `OVO`).

2. **Buka Live Log Streaming di Terminal:**
   ```bash
   npx wrangler tail --format pretty
   ```

3. **Lakukan Uji Transaksi Nyata di Tripay Sandbox:**
   - Buka aplikasi di browser (`https://splend.id` atau URL preview `*.workers.dev`).
   - Daftar/masuk menggunakan Email + Password (verifikasi email OTP 6 digit dari Resend 1x saat daftar, 0 email saat login ulang) atau Google OAuth (0 email), serta verifikasi fitur Lupa Password mengirim tautan reset dari Resend jika diuji.
   - Buat 1 draft undangan, buka Editor, upload 1 foto (verifikasi foto ter-upload ke R2 & tampil via `/api/media/...`).
   - Klik **Aktifkan & Bayar** → pilih **Paket 6 Bulan** dan metode **QRIS** atau **BRIVA**.
   - Pastikan redirect menuju halaman checkout Tripay Sandbox (`https://tripay.co.id/checkout/...`).
   - Di halaman **Simulator Pembayaran Tripay Sandbox**, tandai transaksi tersebut sebagai **PAID / Sukses**.
   - **Verifikasi Hasil:**
     - [ ] Webhook `POST /api/payments/webhooks/tripay` mengembalikan HTTP `200` dengan `{ ok: true, data: { success: true, idempotent: false, status: "paid" } }`.
     - [ ] Status order di `/dashboard/orders/[orderCode]` berubah menjadi `Pembayaran Berhasil` dan undangan berstatus `published`.
     - [ ] Email konfirmasi pembayaran diterima di email akun uji.
     - [ ] Mengirim ulang callback (*Retry Callback* dari dashboard Tripay) tetap mengembalikan HTTP `200` dengan `idempotent: true` tanpa menambah `expires_at` dua kali.
     - [ ] Halaman publik `/u/[slug]?to=Tamu+Uji` dapat dibuka dan submit RSVP terproteksi Turnstile berhasil tersimpan ke D1.

---

## 5. Verifikasi Cloudflare Workers Logs, Traces & Cron Trigger

1. **Verifikasi Konfigurasi Observability di `wrangler.jsonc`:**
   - `observability.enabled: true`
   - `observability.logs.enabled: true` (`head_sampling_rate: 1`)
   - `observability.traces.enabled: true` (`head_sampling_rate: 0.1`)
2. **Cek Dashboard Cloudflare:**
   - Buka **Cloudflare Dashboard** → **Workers & Pages** → **`invitation-platform`**.
   - Masuk ke tab **Logs / Observability**: pastikan event JSON terstruktur muncul saat transaksi Sandbox:
     - `payment.checkout.created`
     - `payment.webhook.paid_confirmed`
     - `payment.webhook.idempotent`
   - Masuk ke tab **Traces**: pastikan trace request SSR & D1 query tercatat.
   - Masuk ke tab **Settings → Triggers → Cron Triggers**: pastikan jadwal `0 2 * * *` (02:00 UTC / 09:00 WIB) aktif terpasang ke handler `scheduled` di `src/worker.ts`.
3. **Uji Manual Cron Maintenance (Lokal / Staging):**
   ```bash
   # Uji endpoint scheduled secara lokal via Wrangler:
   npx wrangler dev --test-scheduled
   # Lalu di terminal lain:
   curl "http://localhost:8787/__scheduled?cron=0+2+*+*+*"
   ```
   Pastikan log JSON `{"event":"cron.daily_maintenance.completed",...}` tercetak tanpa error.

---

## 6. Switch Tripay Sandbox → Production & Go-Live

Setelah seluruh verifikasi Sandbox di Bagian 4 & 5 lulus 100%:

1. **Dapatkan Kredensial Tripay Production:**
   - Pastikan verifikasi KYC/bisnis merchant di Tripay Production sudah disetujui.
   - Salin **Merchant Code**, **API Key**, dan **Private Key** mode **Production** (bukan `DEV-`).
   - Daftarkan Callback URL produksi di dashboard Tripay Production:
     ```text
     https://splend.id/api/payments/webhooks/tripay
     ```

2. **Update Secret Production via `wrangler secret put`:**
   ```bash
   npx wrangler secret put APP_BASE_URL
   # Isi: https://splend.id

   npx wrangler secret put TRIPAY_ENV
   # Isi: production

   npx wrangler secret put TRIPAY_MERCHANT_CODE
   # Isi: <Merchant Code Production>

   npx wrangler secret put TRIPAY_API_KEY
   # Isi: <API Key Production>

   npx wrangler secret put TRIPAY_PRIVATE_KEY
   # Isi: <Private Key Production>
   ```

3. **Setup GitHub Actions CI/CD Secrets & Perilaku `cf-check` (`.github/workflows/ci.yml`):**
   - Job `quality-gate` otomatis berjalan pada setiap `push` dan `pull_request` ke `main` dengan urutan: `npm ci` -> `npm run typecheck` -> `npm run lint` -> `npm run test` -> `npx playwright install --with-deps chromium` -> `npm run test:e2e` -> `npm run build`.
   - Job `deploy` (`needs: quality-gate`, hanya pada `push` ke `refs/heads/main`) memiliki step `cf-check` yang memeriksa apakah `CLOUDFLARE_API_TOKEN` tersedia di GitHub Secrets:
     - **Jika `CLOUDFLARE_API_TOKEN` belum diisi:** `cf-check` menetapkan `enabled=false` dan **melewati** step checkout/build/migrasi/deploy secara aman tanpa membuat workflow CI gagal (merah).
     - **Jika `CLOUDFLARE_API_TOKEN` sudah diisi:** `cf-check` menetapkan `enabled=true`, lalu menjalankan `npm run build`, `npx wrangler d1 migrations apply DB --remote`, dan `npx wrangler deploy` (pastikan `database_id` asli di `wrangler.jsonc` sudah diisi serta `seed.sql` sudah dieksekusi minimal sekali secara manual).
   - Untuk mengaktifkan auto-deploy, tambahkan di **GitHub Repository → Settings → Secrets and variables → Actions**:
     - `CLOUDFLARE_API_TOKEN` (Token dengan izin `Workers Scripts:Edit`, `D1:Edit`, `Workers R2 Storage:Edit`)
     - `CLOUDFLARE_ACCOUNT_ID` (Account ID Cloudflare Anda)

4. **Final Deploy & Smoke Check:**
   ```bash
   npm run build
   npx wrangler deploy
   ```
   - [ ] Buka `https://splend.id/` dan pastikan Showcase & Live Demo berjalan normal.
   - [ ] Cek `npx wrangler tail` selama 5 menit pertama untuk memastikan tidak ada error `5xx` atau kegagalan binding.

# SCHEMA.md — Skema Database D1, Kontrak Data Template & Kontrak API

> **Dokumen ini adalah *Single Source of Truth* untuk struktur data.**
> Jangan mengubah nama tabel, kolom, enum status, atau struktur `InvitationData` tanpa memperbarui dokumen ini dan seluruh tes terkait.

---

## 1. Skema Database Cloudflare D1 (SQLite / Drizzle ORM)

Semua timestamp disimpan dalam format **ISO 8601 UTC string** (`TEXT`, contoh: `2026-12-09T02:30:00.000Z`). **Standar proyek ini: ISO 8601 UTC string (`TEXT`)** untuk keterbacaan & kemudahan debugging. Total terdapat **15 tabel** yang dikelola di `src/db/schema.ts` dan migrasi Drizzle `drizzle/0000_organic_maximus.sql` s.d. `0007_blushing_nicolaos.sql`.

### 1.1 `users`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `email` | `TEXT` | `NOT NULL UNIQUE` | Disimpan lowercase |
| `name` | `TEXT` | `NOT NULL` | Nama tampilan |
| `role` | `TEXT` | `NOT NULL DEFAULT 'client'` | Enum: `'client' \| 'admin'` |
| `auth_provider` | `TEXT` | `NOT NULL` | Enum: `'email_password' \| 'google'` |
| `password_hash` | `TEXT` | `NULL` | Hash PBKDF2-SHA256 (`pbkdf2_sha256$<iter>$<salt>$<hash>`) |
| `google_sub` | `TEXT` | `UNIQUE NULL` | Subject ID unik dari Google OAuth |
| `partner_name` | `TEXT` | `NULL` | Nama brand mitra untuk footer Co-Branding |
| `partner_url` | `TEXT` | `NULL` | Tautan `https://` mitra opsional pada footer Co-Branding |
| `can_self_cobrand` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean (`0` = terkunci, `1` = mitra boleh mengatur sendiri Co-Branding; otomatis aktif saat beli bundling kredit) |
| `credit_balance` | `INTEGER` | `NOT NULL DEFAULT 0` | Saldo kredit mitra (WO) |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 |

### 1.2 `sessions`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Pemilik sesi |
| `token_hash` | `TEXT` | `NOT NULL UNIQUE` | SHA-256 hex dari cookie token |
| `expires_at` | `TEXT` | `NOT NULL` | ISO 8601 |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |

### 1.3 `password_reset_tokens`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Pemilik akun |
| `token_hash` | `TEXT` | `NOT NULL UNIQUE` | SHA-256 hex dari token reset password |
| `expires_at` | `TEXT` | `NOT NULL` | Berlaku 15 menit (ISO 8601) |
| `consumed_at` | `TEXT` | `NULL` | Diisi saat sudah dipakai |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |

*Index:* `idx_password_reset_tokens_user_id (user_id)`.

### 1.4 `pending_registrations`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `email` | `TEXT` | `NOT NULL UNIQUE` | Disimpan lowercase |
| `name` | `TEXT` | `NOT NULL` | Nama tampilan |
| `password_hash` | `TEXT` | `NOT NULL` | Hash PBKDF2-SHA256 (`pbkdf2_sha256$<iter>$<salt>$<hash>`) |
| `otp_code_hash` | `TEXT` | `NOT NULL` | SHA-256 hex dari `${email}:${otpCode}` |
| `attempts` | `INTEGER` | `NOT NULL DEFAULT 0` | Jumlah percobaan salah (maks 5 kali) |
| `expires_at` | `TEXT` | `NOT NULL` | Berlaku 10 menit (ISO 8601) |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 |

### 1.5 `templates`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Slug unik, misal `'the-wedding-times'`, `'full-foto'` |
| `name` | `TEXT` | `NOT NULL` | Nama tampilan, misal `'The Wedding Times'`, `'The Lookbook'` (untuk `id = 'full-foto'`) |
| `category` | `TEXT` | `NOT NULL` | Kategori aktual: `'editorial'`, `'vintage'`, `'creative'`, `'modern'` |
| `description` | `TEXT` | `NOT NULL` | Deskripsi singkat untuk katalog |
| `thumbnail_url` | `TEXT` | `NOT NULL` | URL gambar preview (`/templates/<id>/thumbnail.png`) |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | Boolean (`0` / `1`) |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0` | Urutan tampil di showcase |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |

### 1.6 `plans`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Slug paket (`^[a-z0-9-]{3,40}$`), seed awal: `'plan-6m'`, `'plan-12m'` |
| `name` | `TEXT` | `NOT NULL` | Nama paket (2–80 karakter), misal `'Paket 6 Bulan'`, `'Paket 12 Bulan'` |
| `price_idr` | `INTEGER` | `NOT NULL` | Harga aktif dalam Rupiah (`10.000`–`100.000.000`) |
| `original_price_idr` | `INTEGER` | `NULL` | Harga normal sebelum promo (harga coret, opsional; harus `> price_idr` bila diisi) |
| `promo_label` | `TEXT` | `NULL` | Badge promo singkat (maks 40 karakter) |
| `duration_months` | `INTEGER` | `NOT NULL` | Durasi aktif dalam bulan (`1`–`60`; seed awal `6` dan `12`) |
| `max_photos` | `INTEGER` | `NOT NULL` | Batas jumlah foto galeri (`1`–`25`; seed awal `10` dan `25`) |
| `allow_custom_music` | `INTEGER` | `NOT NULL DEFAULT 0` | Boolean (`0` / `1`) |
| `credit_cost` | `INTEGER` | `NULL` | Jumlah kredit mitra untuk menukar paket (`NULL` = tidak dapat ditukar kredit; seed awal `1` dan `2`) |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | Boolean (`0` / `1`) |

### 1.6.1 `promo_codes`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `code` | `TEXT` | `NOT NULL UNIQUE` | Disimpan UPPERCASE, regex `^[A-Z0-9_-]{3,32}$` |
| `description` | `TEXT` | `NOT NULL DEFAULT ''` | Catatan/deskripsi voucher (maks 160 karakter) |
| `discount_type` | `TEXT` | `NOT NULL` | Enum: `'percent' \| 'fixed'` |
| `discount_value` | `INTEGER` | `NOT NULL` | Jika `'percent'`: `1..90`; jika `'fixed'`: `1.000..100.000.000` |
| `max_discount_idr` | `INTEGER` | `NULL` | Batas maksimal potongan IDR (`>= 1.000`, khusus `'percent'`) |
| `min_order_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Minimal harga paket agar voucher berlaku |
| `max_uses` | `INTEGER` | `NULL` | Batas total pemakaian sukses (`NULL` = tanpa batas) |
| `used_count` | `INTEGER` | `NOT NULL DEFAULT 0` | Jumlah pemakaian sukses (`paid`) |
| `starts_at` | `TEXT` | `NULL` | ISO 8601 UTC mulai berlaku |
| `expires_at` | `TEXT` | `NULL` | ISO 8601 UTC berakhir |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | Boolean (`0` / `1`) |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 |

### 1.7 `invitations`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id)` | Pemilik undangan |
| `template_id` | `TEXT` | `NOT NULL REFERENCES templates(id)` | Template yang dipilih |
| `plan_id` | `TEXT` | `NULL REFERENCES plans(id)` | Diisi saat memilih paket / aktif |
| `slug` | `TEXT` | `NOT NULL UNIQUE` | URL unik (`/u/[slug]`), regex `^[a-z0-9-]{3,60}$` |
| `status` | `TEXT` | `NOT NULL DEFAULT 'draft'` | Enum: `'draft' \| 'published' \| 'expired' \| 'archived'` |
| `data_json` | `TEXT` | `NOT NULL` | JSON tervalidasi `InvitationDataSchema` |
| `published_at` | `TEXT` | `NULL` | Waktu pertama kali aktif |
| `expires_at` | `TEXT` | `NULL` | Waktu berakhirnya masa aktif |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 |

*Indexes:* `idx_invitations_user_id (user_id)`, `idx_invitations_status_expires (status, expires_at)`.

### 1.8 `orders`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `order_code` | `TEXT` | `NOT NULL UNIQUE` | Merchant ref (`external_id` / `merchant_ref`) ke payment gateway |
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id)` | Pembeli |
| `invitation_id` | `TEXT` | `NOT NULL REFERENCES invitations(id)` | Undangan target |
| `plan_id` | `TEXT` | `NOT NULL REFERENCES plans(id)` | Paket yang dibeli |
| `order_type` | `TEXT` | `NOT NULL` | Enum: `'activation' \| 'renewal'` |
| `amount_idr` | `INTEGER` | `NOT NULL` | Nominal tagihan akhir setelah diskon (`0` untuk penukaran kredit mitra) |
| `promo_code` | `TEXT` | `NULL` | Snapshot kode voucher yang diterapkan saat checkout |
| `discount_idr` | `INTEGER` | `NOT NULL DEFAULT 0` | Snapshot nominal potongan voucher (IDR) |
| `credits_used` | `INTEGER` | `NOT NULL DEFAULT 0` | Jumlah kredit mitra yang ditukarkan (`0` untuk pembayaran Rupiah) |
| `payment_gateway` | `TEXT` | `NOT NULL` | `'fintar'`, `'tripay'`, `'mock'`, atau `'credits'` |
| `payment_method` | `TEXT` | `NOT NULL` | Misal `'QRIS'`, `'BRIVA'` |
| `status` | `TEXT` | `NOT NULL DEFAULT 'pending'` | Enum: `'pending' \| 'paid' \| 'expired' \| 'failed'` |
| `gateway_ref` | `TEXT` | `NULL` | Reference transaksi dari payment gateway |
| `checkout_url` | `TEXT` | `NULL` | URL halaman pembayaran gateway |
| `paid_at` | `TEXT` | `NULL` | Waktu pembayaran terkonfirmasi |
| `raw_webhook_json` | `TEXT` | `NULL` | Payload webhook terakhir untuk audit |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 |

*Indexes:* `idx_orders_user_id (user_id)`, `idx_orders_invitation_id (invitation_id)`.

### 1.9 `guests`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `invitation_id` | `TEXT` | `NOT NULL REFERENCES invitations(id) ON DELETE CASCADE` | Undangan terkait |
| `name` | `TEXT` | `NOT NULL` | Nama tamu (untuk `?to=...`) |
| `phone` | `TEXT` | `NULL` | Nomor WA opsional (format `628...`) |
| `group_label` | `TEXT` | `NULL` | Misal `'Keluarga'`, `'Kantor'` |
| `is_sent` | `INTEGER` | `NOT NULL DEFAULT 0` | Penanda sudah dikirim WA |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |

*Index:* `idx_guests_invitation_id (invitation_id)`.

### 1.10 `rsvps`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `invitation_id` | `TEXT` | `NOT NULL REFERENCES invitations(id) ON DELETE CASCADE` | Undangan terkait |
| `guest_name` | `TEXT` | `NOT NULL` | Maks 100 karakter |
| `attendance` | `TEXT` | `NOT NULL` | Enum: `'hadir' \| 'tidak_hadir' \| 'ragu'` |
| `guest_count` | `INTEGER` | `NOT NULL DEFAULT 1` | 1–10 |
| `message` | `TEXT` | `NOT NULL DEFAULT ''` | Ucapan, maks 500 karakter |
| `is_hidden` | `INTEGER` | `NOT NULL DEFAULT 0` | Moderasi oleh pemilik undangan |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |

*Index:* `idx_rsvps_invitation_created (invitation_id, created_at DESC)`.

### 1.11 `media_assets`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `invitation_id` | `TEXT` | `NOT NULL REFERENCES invitations(id) ON DELETE CASCADE` | Undangan pemilik |
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id)` | Uploader |
| `r2_key` | `TEXT` | `NOT NULL UNIQUE` | Key di Cloudflare R2 |
| `asset_type` | `TEXT` | `NOT NULL` | Enum: `'image' \| 'audio'` |
| `mime_type` | `TEXT` | `NOT NULL` | Misal `'image/webp'`, `'audio/mpeg'` |
| `size_bytes` | `INTEGER` | `NOT NULL` | Ukuran file |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |

### 1.12 `credit_bundles`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Slug (`^[a-z0-9-]{3,40}$`), seed awal `'wo-5-credits'`, `'wo-10-credits'` |
| `name` | `TEXT` | `NOT NULL` | Nama bundling (2–80 karakter) |
| `description` | `TEXT` | `NOT NULL DEFAULT ''` | Deskripsi singkat (maks 200 karakter) |
| `credits` | `INTEGER` | `NOT NULL` | Jumlah kredit (`1..1000`) |
| `price_idr` | `INTEGER` | `NOT NULL` | Harga bundling IDR (`>= 10.000`) |
| `original_price_idr` | `INTEGER` | `NULL` | Harga coret opsional (`> price_idr`) |
| `promo_label` | `TEXT` | `NULL` | Label badge promo singkat (maks 40 karakter) |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | Boolean (`0` / `1`) |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 |

### 1.13 `credit_orders`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `order_code` | `TEXT` | `NOT NULL UNIQUE` | Format `CRD-YYYYMMDD-XXXXXX` |
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id)` | Mitra pembeli |
| `bundle_id` | `TEXT` | `NOT NULL REFERENCES credit_bundles(id)` | Referensi paket bundling |
| `credits_amount` | `INTEGER` | `NOT NULL` | Snapshot jumlah kredit saat checkout |
| `amount_idr` | `INTEGER` | `NOT NULL` | Snapshot harga IDR saat checkout |
| `payment_gateway` | `TEXT` | `NOT NULL` | `'fintar'`, `'tripay'`, atau `'mock'` |
| `payment_method` | `TEXT` | `NOT NULL` | Misal `'QRIS'`, `'BRIVA'` |
| `status` | `TEXT` | `NOT NULL DEFAULT 'pending'` | Enum: `'pending' \| 'paid' \| 'expired' \| 'failed'` |
| `gateway_ref` | `TEXT` | `NULL` | Reference transaksi dari payment gateway |
| `checkout_url` | `TEXT` | `NULL` | URL halaman pembayaran gateway |
| `paid_at` | `TEXT` | `NULL` | ISO 8601 |
| `raw_webhook_json` | `TEXT` | `NULL` | Payload webhook terakhir untuk audit |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 |

*Indexes:* `idx_credit_orders_user_id (user_id)`, `idx_credit_orders_bundle_id (bundle_id)`.

### 1.14 `credit_transactions`
| Kolom | Tipe | Constraint | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID v4 |
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Pemilik saldo kredit |
| `type` | `TEXT` | `NOT NULL` | Enum: `'bundle_purchase' \| 'redemption' \| 'admin_adjustment'` |
| `delta` | `INTEGER` | `NOT NULL` | Perubahan saldo (+ penambahan / - pemakaian) |
| `balance_after` | `INTEGER` | `NOT NULL` | Saldo akhir setelah mutasi |
| `reference_id` | `TEXT` | `NULL` | `order_code` / `invitation_id` / `admin_id` |
| `note` | `TEXT` | `NOT NULL DEFAULT ''` | Catatan audit mutasi kredit |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 |

*Index:* `idx_credit_transactions_user_created (user_id, created_at DESC)`.

---

## 2. Kontrak JSON Template (`InvitationDataSchema` — Zod)

Sumber kode: `src/core/schemas/invitation.ts`. Semua template `.astro` menerima props `TemplateRenderProps` (`src/templates/shared/types.ts`): `{ data, guestName?, isPreview?, isDraft?, embedMode?, openContent?, focusSection?, slug, wishes?, turnstileSiteKey?, partnerName?, partnerUrl? }`.

```ts
import { z } from "zod";

const httpsUrl = z
  .url()
  .refine((u) => u.startsWith("https://"), "URL harus menggunakan protokol https://");

export const THEME_PRESET_IDS = [
  "classic",
  "oat-pearl",
  "matcha-linen",
  "blue-aura",
  "persimmon-clay",
  "jade-mineral",
  "velvet-plum",
  "mocha-suede",
  "lilac-haze",
  "ballet-blush",
  "chrome-slate",
  "honey-amber",
] as const;

export type ThemePresetId = (typeof THEME_PRESET_IDS)[number];
export const ThemePresetSchema = z.enum(THEME_PRESET_IDS);
export const ThemeModeSchema = z.enum(["light", "dark"]);

export const PersonSchema = z.object({
  fullName: z.string().min(1).max(120),
  nickName: z.string().min(1).max(40),
  parentsInfo: z.string().max(200).default(""),
  instagram: z.string().max(120).optional(),
  threads: z.string().max(120).optional(),
  twitter: z.string().max(120).optional(),
  tiktok: z.string().max(120).optional(),
  facebook: z.string().max(120).optional(),
  photoUrl: httpsUrl.optional(),
});

export const EventItemSchema = z.object({
  title: z.string().min(1).max(80),          // Contoh: "Akad Nikah", "Resepsi"
  dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().min(1).max(20),      // Contoh: "08:00 WIB"
  endTime: z.string().max(20).optional(),    // Contoh: "10:00 WIB" atau "Selesai"
  venueName: z.string().min(1).max(120),
  address: z.string().min(1).max(300),
  mapsUrl: httpsUrl.optional(),
});

export const StoryItemSchema = z.object({
  year: z.string().min(1).max(20),
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  photoUrl: httpsUrl.optional(),
});

export const GiftAccountSchema = z.object({
  bankOrWallet: z.string().min(1).max(60),   // Contoh: "BCA", "MANDIRI", "GOPAY"
  accountNumber: z.string().min(1).max(50),
  accountHolder: z.string().min(1).max(100),
});

export const NavThumbsSchema = z.object({
  saveDate: httpsUrl.optional(),
  couple: httpsUrl.optional(),
  story: httpsUrl.optional(),
  events: httpsUrl.optional(),
  gallery: httpsUrl.optional(),
  rsvp: httpsUrl.optional(),
});

export const InvitationDataSchema = z.object({
  meta: z.object({
    title: z.string().min(1).max(120),       // Untuk <title> & OpenGraph WA
    openingQuote: z.string().max(400).default(""),
    coverImageUrl: httpsUrl.optional(),
    musicUrl: httpsUrl.optional(),
    navThumbs: NavThumbsSchema.optional(),   // Background kustom 6 ikon navigasi/chapter
  }),
  couple: z.object({
    groom: PersonSchema,
    bride: PersonSchema,
  }),
  events: z.array(EventItemSchema).min(1).max(5),
  gallery: z.array(httpsUrl).max(25).default([]),
  stories: z.array(StoryItemSchema).max(10).default([]),
  gifts: z.object({
    enabled: z.boolean().default(true),
    accounts: z.array(GiftAccountSchema).max(5).default([]),
    shippingAddress: z.string().max(300).optional(),
    qrisImageUrl: httpsUrl.optional(),       // URL gambar QRIS (https://)
    qrisCaption: z.string().max(120).optional(), // Nama merchant/pemilik QRIS
  }),
  settings: z.object({
    themePreset: ThemePresetSchema.optional(),
    themeMode: ThemeModeSchema.optional(),
    rsvpEnabled: z.boolean().default(true),
    showWishes: z.boolean().default(true),
    whatsappMessageTemplate: z
      .string()
      .max(1000)
      .default(
        "Kepada Yth. {guestName},\n\nTanpa mengurangi rasa hormat, kami mengundang Anda untuk menghadiri acara pernikahan kami:\n{link}",
      ),
  }),
});

export type PersonData = z.infer<typeof PersonSchema>;
export type EventItemData = z.infer<typeof EventItemSchema>;
export type StoryItemData = z.infer<typeof StoryItemSchema>;
export type GiftAccountData = z.infer<typeof GiftAccountSchema>;
export type NavThumbsData = z.infer<typeof NavThumbsSchema>;
export type InvitationData = z.infer<typeof InvitationDataSchema>;
```

- `meta.navThumbs` (opsional): Pengaturan gambar background kustom (URL `https://`) untuk 6 ikon navigasi/chapter (`saveDate`, `couple`, `story`, `events`, `gallery`, `rsvp`) yang diprioritaskan pada `resolveTemplateMedia()` sebelum jatuh ke fallback otomatis.
- `couple.groom` & `couple.bride`: Mendukung hingga 5 tautan media sosial (`instagram`, `threads`, `twitter`, `tiktok`, `facebook`) yang dirender melalui `SocialLinks.astro` + `buildSocialUrl()` (menolak URL non-`https://`).
- `gifts.qrisImageUrl` & `gifts.qrisCaption`: Menampilkan kartu QRIS terdedikasi (`GiftQrisBox.astro`) lengkap dengan lightbox preview dan tombol **Unduh QRIS**.
- `settings.themePreset` & `settings.themeMode`: Mendukung 12 preset warna (`THEME_PRESET_IDS`) dan mode `"light" | "dark"`.

---

## 3. Kontrak Endpoint API

Format respons standar untuk semua endpoint JSON:
- Sukses: `{ "ok": true, "data": ... }`
- Error: `{ "ok": false, "error": { "code": "STRING_CODE", "message": "Pesan ramah pengguna" } }`

### 3.1 Auth (`/api/auth/*`)
| Method | Endpoint | Auth | Deskripsi |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Publik + Turnstile | Tahap Pre-Signup OTP: validasi data & `StrongPasswordSchema` (8–128 karakter, huruf kecil, huruf besar, angka), cek duplikat `users`, upsert ke `pending_registrations` (TTL 10 menit), kirim 1 email OTP 6 digit (`200 OK { verificationRequired: true, email, expiresInSeconds: 600 }`) tanpa membuat user/session |
| `POST` | `/api/auth/register/verify` | Publik | Verifikasi OTP 6 digit (maks 5 percobaan), insert user ke `users` (`role = 'client'`, `auth_provider = 'email_password'`), hapus `pending_registrations`, buat `sessions`, dan set HTTP-only cookie (`201 Created`) |
| `POST` | `/api/auth/login` | Publik + Turnstile | Login Email + Password (`min(1).max(128)` agar kompatibel dengan akun lama), verifikasi PBKDF2 hash, buat `sessions`, set HTTP-only cookie (`0` email terkirim) |
| `POST` | `/api/auth/forgot-password` | Publik + Turnstile | Kirim email tautan reset password (TTL 15 menit) dengan respons generik `200 OK` |
| `POST` | `/api/auth/reset-password` | Publik | Verifikasi token reset, validasi `StrongPasswordSchema` pada `newPassword`, update `password_hash`, dan hapus seluruh `sessions` lama user |
| `GET` | `/api/auth/google` | Publik | Guard `isGoogleOAuthConfigured(env)` (redirect ke `/login?error=google_not_configured` bila kosong/placeholder), lalu mulai alur Google OAuth 2.0 + PKCE (`state` & `code_verifier` di cookie `HttpOnly`, `0` email terkirim) |
| `GET` | `/api/auth/google/callback` | Publik | Validasi `state`, tukar `code`, tautkan/buat user (`email_verified === true`), bersihkan `pending_registrations` bila ada, buat `sessions`, dan redirect (`0` email terkirim) |
| `POST` | `/api/auth/logout` | User | Hapus session dari D1 & bersihkan cookie |
| `GET` | `/api/auth/me` | User | Mengembalikan profil user aktif |
| `GET` | `/api/auth/mock-outbox` | Lokal/Test (`EMAIL_PROVIDER=mock`) | Membaca email mock terbaru berdasarkan query `?email=...` (`403 MOCK_DISABLED` di mode `resend`) |

### 3.2 Publik & Media (`/api/public/*`, `/api/media/*`)
| Method | Endpoint | Auth | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/public/templates` | Publik | Daftar template aktif terurut `sortOrder ASC` untuk katalog |
| `GET` | `/api/public/plans` | Publik | Daftar paket aktif terurut (`priceIdr ASC, durationMonths ASC, id ASC`) lengkap dengan `originalPriceIdr`, `promoLabel`, `creditCost`, dan flag dinamis `isMostPopular` (berdasarkan penjualan `paid` tertinggi; tanpa membocorkan jumlah order mentah) |
| `GET` | `/api/public/invitations/:slug/rsvps` | Publik | Daftar ucapan yang tidak di-hide (`is_hidden = 0`) untuk undangan `published` (maks 100) |
| `POST` | `/api/public/invitations/:slug/rsvp` | Publik + Turnstile | Kirim RSVP & ucapan (hanya jika undangan `published`) |
| `GET` | `/api/media/:key` (`[...key]`) | Publik | Menyajikan objek gambar/audio dari Cloudflare R2 (`MEDIA_BUCKET`) dengan validasi `isValidMediaR2Key`, `Cache-Control: public, max-age=31536000, immutable`, dan `X-Content-Type-Options: nosniff` |

### 3.3 Client Dashboard (`/api/dashboard/*` — Wajib Login & Kepemilikan Data)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/dashboard/invitations` | List semua undangan milik user |
| `POST` | `/api/dashboard/invitations` | Buat draft undangan baru (`templateId`, `slug`, `data` opsional) |
| `GET` | `/api/dashboard/invitations/:id` | Ambil detail undangan milik user (beserta limit paket & daftar media) |
| `PATCH` | `/api/dashboard/invitations/:id` | Update `templateId`, `slug`, atau `data` / `data_json` (validasi Zod) |
| `DELETE` | `/api/dashboard/invitations/:id` | Hapus undangan draft (+ hapus aset R2 terkait) |
| `GET` | `/api/dashboard/invitations/:id/media` | List aset media yang sudah diupload untuk undangan terkait |
| `POST` | `/api/dashboard/invitations/:id/media` | Upload foto/audio ke R2 + simpan ke `media_assets` |
| `DELETE` | `/api/dashboard/invitations/:id/media/:assetId` | Hapus aset dari R2 & `media_assets` |
| `GET` | `/api/dashboard/invitations/:id/guests` | List daftar tamu |
| `POST` | `/api/dashboard/invitations/:id/guests` | Tambah 1 atau bulk daftar tamu |
| `PATCH` | `/api/dashboard/invitations/:id/guests/:guestId` | Update data tamu / tandai `is_sent` |
| `DELETE` | `/api/dashboard/invitations/:id/guests/:guestId` | Hapus tamu |
| `GET` | `/api/dashboard/invitations/:id/rsvps` | List semua RSVP + ringkasan hadir/tidak hadir + export CSV (`?format=csv`) |
| `PATCH` | `/api/dashboard/invitations/:id/rsvps/:rsvpId` | Toggle moderasi `is_hidden` |
| `PATCH` | `/api/dashboard/partner-branding` | Atur/nonaktifkan Co-Branding mandiri (`partnerName`, `partnerUrl` wajib `https://`) bila user memiliki `can_self_cobrand = 1` atau `role === 'admin'` (ditolak `403 COBRANDING_LOCKED` bila terkunci) |

> **Catatan Preview SSR Terautentikasi:** Halaman `/dashboard/invitations/:id/preview` mendukung `GET` (`?openContent=1&embed=1&section=...&to=...`) dan `POST` (JSON `{ templateId, data, openContent, embedMode, focusSection }`) untuk merender Live Preview di `InvitationEditor.tsx`.

### 3.4 Pembayaran, Kredit Mitra & Webhook (`/api/payments/*`, `/api/credits/*`)
| Method | Endpoint | Auth | Deskripsi |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/payments/validate-promo` | User | Validasi kode voucher terhadap `planId` di server via `evaluatePromoDiscount` & kembalikan preview diskon |
| `POST` | `/api/payments/checkout` | User | Validasi paket + metode pembayaran aktif + `promoCode` opsional di server, buat `orders` (`pending`, simpan `promo_code` & `discount_idr`), & panggil `PaymentGatewayAdapter.createInvoice()` (dengan failover opsional bila `PAYMENT_FALLBACK_PROVIDER` diset) (`201 Created`) |
| `GET` | `/api/payments/orders/:orderCode` | User | Cek status order milik user (atau semua order untuk `admin`) |
| `POST` | `/api/payments/mock-complete` | User (`PAYMENT_PROVIDER=mock`) | Mensimulasikan webhook `PAID` / `EXPIRED` / `FAILED` untuk order milik user saat pengembangan lokal / E2E (`403 MOCK_DISABLED` di mode `fintar`/`tripay`) |
| `GET` | `/api/credits/me` | User | Mengembalikan `creditBalance`, daftar `credit_bundles` aktif, `recentOrders` (`credit_orders` milik user), dan riwayat `transactions` (`credit_transactions`, maks 30) |
| `POST` | `/api/credits/checkout` | User | Membeli paket bundling kredit WO (`bundleId`, `method` tervalidasi sesuai provider aktif) -> membuat `credit_orders` (`CRD-...`) & invoice gateway (`201 Created`) |
| `POST` | `/api/credits/mock-complete` | User (`PAYMENT_PROVIDER=mock`) | Mensimulasikan webhook `PAID` / `EXPIRED` / `FAILED` untuk `credit_orders` milik user saat pengembangan lokal (`403 MOCK_DISABLED` di mode non-mock) |
| `POST` | `/api/credits/redeem` | User | Menukarkan kredit mitra secara atomik (`WHERE credit_balance >= creditCost`) untuk mengaktifkan/memperpanjang undangan milik user, mencatat order `amount_idr = 0`, `credits_used = creditCost`, & ledger `redemption` |
| `POST` | `/api/payments/webhooks/fintar` | `Fintar-Signature-V1` | Verifikasi signature HMAC-SHA256 + timestamp `<= 300s` Fintar -> update `orders` atau `credit_orders` (menambah `credit_balance` & ledger `bundle_purchase`), aktifkan/perpanjang undangan, & naikkan `promo_codes.used_count` secara atomik dan idempoten |
| `POST` | `/api/payments/webhooks/tripay` | HMAC Signature | Verifikasi signature Tripay (atau Mock saat `PAYMENT_PROVIDER=mock`) -> update `orders` atau `credit_orders`, aktifkan/perpanjang undangan, & naikkan `promo_codes.used_count` secara atomik dan idempoten |

### 3.5 Mini Admin Panel (`/api/admin/*` — Wajib Login & `role === 'admin'`)
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/admin/overview` | Ringkasan metrik platform (total user, undangan per status, order, omzet `paid` IDR dari `orders` + `credit_orders` tanpa *double-counting*) |
| `GET` / `POST` | `/api/admin/plans` | List paket (termasuk `paidOrderCount`, `creditCost` & `isMostPopular`) dan tambah paket baru (`id` slug `^[a-z0-9-]{3,40}$`, tolak duplikat `409`) |
| `PATCH` / `DELETE` | `/api/admin/plans/:id` | Update paket (`priceIdr`, `originalPriceIdr`, `promoLabel`, `creditCost`, durasi, kuota, status) atau hapus paket yang belum pernah dipakai (tolak `409 PLAN_IN_USE` jika sudah direferensikan `orders`/`invitations`) |
| `GET` / `POST` | `/api/admin/credit-bundles` | List seluruh `credit_bundles` (beserta jumlah order `paid`) & buat bundling kredit WO baru |
| `PATCH` / `DELETE` | `/api/admin/credit-bundles/:id` | Update bundling kredit atau hapus bundling belum terpakai (tolak `409 BUNDLE_IN_USE` jika sudah pernah dibeli di `credit_orders`) |
| `GET` / `POST` | `/api/admin/promos` | List & buat kode voucher diskon (`promo_codes`) |
| `PATCH` / `DELETE` | `/api/admin/promos/:id` | Update detail/kuota/jadwal/status atau hapus kode voucher |
| `GET` / `PATCH` | `/api/admin/templates`, `/api/admin/templates/:id` | List & toggle `isActive` / `sortOrder` template |
| `GET` / `PATCH` | `/api/admin/invitations`, `/api/admin/invitations/:id/override` | Cari undangan (`?q=&status=`) & override CS (`slug`, `status`, `expiresAt`, `extendMonths`) |
| `GET` | `/api/admin/orders` | List transaksi terbaru (termasuk `creditsUsed`) beserta filter `?status=`, pencarian `?q=`, dan `?limit=` (maks 100) |
| `GET` | `/api/admin/users` | Cari user berdasarkan `email`/`name`/`partner_name` (`?q=`), filter `?partnersOnly=1`, menyertakan `creditBalance` & `canSelfCobrand`, dan `?limit=` |
| `PATCH` | `/api/admin/users/:id/partner` | Atur/nonaktifkan Co-Branding mitra (`partnerName`, `partnerUrl` wajib `https://`, serta toggle `canSelfCobrand`) pada user |
| `POST` | `/api/admin/users/:id/credits` | Penyesuaian saldo kredit mitra manual oleh Admin (`delta != 0`, `note` wajib, tolak `400` jika saldo hasil `< 0`) + catat `credit_transactions` (`admin_adjustment`) |

# Wedgram (Instawedding) — Template Undangan Digital

Template undangan pernikahan digital statis (**HTML, CSS, Vanilla JS**) bergaya **Instagram Feed & Stories** yang dirancang agar mudah dikustomisasi untuk banyak klien hanya dari satu file konfigurasi, serta siap di-deploy ke **Cloudflare Pages** + **Cloudflare R2** tanpa proses build.

---

## 1. Struktur Folder & Fungsi File

```text
instawedding/
├── cover carosel/          # Folder foto-foto undangan lokal (bisa diganti URL Cloudflare R2)
├── css/
│   └── style.css           # Master stylesheet, layout responsif IG, & 6 tema warna (Light/Dark)
├── js/
│   ├── client-config.js    # Pusat seluruh data klien (mempelai, acara, story, foto, rekening, tema)
│   ├── rsvp-handler.js     # Handler RSVP (Google Form) + Buku Ucapan (Google Sheets JSON & localStorage)
│   └── app.js              # Controller utama: render data, stories, feed, countdown, & interaksi UI
├── index.html              # Kerangka halaman utama undangan
└── readme.MD               # Dokumentasi lengkap ini
```

---

## 2. Penjelasan Mekanisme Kerja

### A. Arsitektur Data-Driven (1 Konfigurasi untuk Semua)
Template ini memisahkan **tampilan (`index.html` & `css/style.css`)** dari **data (`js/client-config.js`)**:
1. Saat halaman dimuat, `js/client-config.js` mengisi objek global `window.CLIENT_CONFIG`.
2. `js/app.js` membaca `window.CLIENT_CONFIG` lalu me-render seluruh konten secara dinamis ke dalam DOM `index.html` (profil mempelai, kutipan/ayat, daftar acara, dresscode, perjalanan cinta/story, galeri foto, hingga rekening tanda kasih).
3. Dengan mekanisme ini, Anda **tidak perlu mengedit `index.html`** saat membuat undangan untuk klien baru.

### B. Mekanisme Tema & Mode (`light` / `dark`)
- `css/style.css` menyediakan 6 preset tema warna yang masing-masing mendukung mode `light` dan `dark` menggunakan CSS Variables.
- Saat halaman dibuka, `app.js` membaca `tema` dan `mode` dari `CLIENT_CONFIG`, lalu menerapkannya ke elemen root halaman.
- Jika terdapat parameter `?tema=` atau `?mode=` di URL, nilai dari URL akan **meng-override** pengaturan bawaan di `client-config.js` (berguna untuk preview cepat).

### C. Mekanisme Parameter URL
- **Nama Tamu (`?to=`):** `app.js` membaca parameter `to` dari URL, mendekode karakter spasi (`+` atau `%20`), lalu menampilkannya pada halaman sampul/undangan sebagai nama tamu yang dituju.
- **Override Tema & Mode (`?tema=` & `?mode=`):** Mengubah tampilan secara instan tanpa mengubah kode.

### D. Mekanisme Interaksi Ala Instagram
- **Cover / Halaman Pembuka:** Menampilkan foto sampul, nama pasangan, dan nama tamu (`?to=`).
- **Stories & Feed:** Foto dan cerita perjalanan cinta ditampilkan menyerupai IG Stories dan IG Feed yang interaktif (swipe/klik, like, bookmark, share, dan toast notifikasi).
- **Countdown Timer:** `app.js` menghitung mundur secara real-time menuju `acara.tanggalUtama` (format ISO `YYYY-MM-DDTHH:mm:ss`).
- **Tanda Kasih:** Menyediakan kartu rekening bank & e-wallet (13 logo SVG bawaan), section **QRIS** terpisah lengkap dengan tombol **Download QRIS**, tombol salin nomor rekening/alamat kado ke clipboard, serta tombol konfirmasi via WhatsApp.
- **SEO & Preview WhatsApp:** Meta tag Open Graph (`og:image`, `og:title`, `og:description`) di `index.html` untuk preview link WhatsApp, serta atribut `alt` gambar yang terintegrasi otomatis dengan nama mempelai di `client-config.js`.

### E. Mekanisme RSVP & Buku Ucapan (Hybrid)
`js/rsvp-handler.js` menggunakan pendekatan hybrid agar cepat, tetap berfungsi saat offline, dan tersimpan permanen:
1. **Tampil Instan (`localStorage`):** Saat tamu mengirim RSVP, ucapan langsung disimpan ke `localStorage` browser (`scrapbook_wedding_wishes_v1`) dan langsung muncul di daftar ucapan tanpa menunggu reload.
2. **Simpan Permanen (Google Form):** Data dikirim secara asynchronous (`fetch` dengan `mode: "no-cors"`) ke `GOOGLE_FORM_URL` menggunakan `FormData` dan `ENTRY_IDS` masing-masing field.
3. **Sinkronisasi Global (Google Sheets JSON):** Saat halaman pertama kali dibuka, `rsvp-handler.js` mengambil data ucapan terbaru dari `WISHES_JSON_URL` (Web App Google Apps Script), menyimpannya ke `localStorage`, lalu me-render ulang daftar ucapan. Jika offline/gagal fetch, sistem otomatis fallback ke data `localStorage`.

---

## 3. Cara Pengoperasian (Setup Klien Baru)

### Langkah 1: Siapkan Foto Klien
- Simpan foto-foto klien ke folder `cover carosel/` (disarankan format `.webp` agar ringan), **atau**
- Upload foto ke **Cloudflare R2** lalu salin URL publiknya untuk dimasukkan ke `js/client-config.js`.

### Langkah 2: Isi Data Klien di `js/client-config.js`
Buka `js/client-config.js` dan sesuaikan properti berikut:
1. **`tema` & `mode`**: Pilih salah satu tema (`"ig-classic"`, `"matcha-oat"`, `"lavender-haze"`, `"y2k-cyber"`, `"espresso-martini"`, `"butter-sky"`) dan mode (`"light"` atau `"dark"`).
2. **`pasangan`**:
   - `username`, `panggilan`, `bio`
   - `wanita` & `pria`: `nama`, `username`, `orangTua`, serta `sosmed` (`instagram`, `tiktok`, `x`).
3. **`kutipan`**: `arab`, `terjemahan`, dan `sumber` (misal: `"QS. Ar-Rum Ayat 21"`).
4. **`acara`**:
   - `tanggalUtama`: Format ISO `"YYYY-MM-DDTHH:mm:ss"` (dipakai untuk countdown).
   - `tanggalTeks`: Teks tanggal utama yang tampil di UI.
   - `daftar`: Array objek acara (`judul`, `tanggal`, `jam`, `lokasi`, `alamat`, `mapsUrl`). Anda bisa menambah atau memberi komentar `//` pada acara yang tidak dipakai.
5. **`dresscode`** *(opsional)*: `judul`, `deskripsi`, dan array `warna` (`nama`, `hex`). Beri komentar `//` jika tidak digunakan.
6. **`story`**: Array chapter perjalanan cinta (`badge`, `tanggal`, `cerita`).
7. **`tandaKasih`**:
   - `whatsappKonfirmasi`: Nomor WA format internasional tanpa `+` (contoh: `"6281234567890"`).
   - `rekening`: Array `{ bank, nomor, atasNama }`. Mendukung logo SVG otomatis untuk `BCA`, `MANDIRI`, `BRI`, `BNI`, `BSI`, `CIMB`, `DANAMON`, `OCBC`, `PERMATA`, `GOPAY`, `OVO`, `DANA`, dan `SHOPEEPAY`.
   - `qris`: `{ aktif, gambar, nama }` untuk menampilkan section QRIS terpisah beserta tombol **Download QRIS**.
   - `alamatKado`: `{ penerima, alamat, telepon }`.
8. **`foto`**: Path lokal (`"./cover carosel/1.webp"`) atau URL Cloudflare R2 untuk `cover`, `mempelai-wanita`, `mempelai-pria`, `story-1`..`story-3`, dan array `galeri`.

### Langkah 3: Pengaturan RSVP & Buku Ucapan (`js/rsvp-handler.js`)
Form RSVP menggunakan 4 field standar:
- `#rsvp-name` (Nama Lengkap)
- `#rsvp-status` (`Hadir`, `Masih Ragu`, `Tidak Hadir`)
- `#rsvp-guests` (Jumlah Tamu)
- `#rsvp-message` (Ucapan & Doa)

#### A. Koneksi ke Google Form (Menyimpan Data)
1. Buat Google Form dengan 4 pertanyaan berurutan: **Nama Lengkap**, **Konfirmasi Kehadiran**, **Jumlah Tamu**, **Ucapan & Doa**.
2. Klik **⋮ → Get pre-filled link**, isi contoh data, lalu salin link-nya untuk mendapatkan ID masing-masing field (`entry.XXXXX`).
3. Di `js/rsvp-handler.js`, isi `GOOGLE_FORM_URL` (akhiri dengan `/formResponse`) dan `ENTRY_IDS` (`nama`, `status`, `tamu`, `pesan`).

#### B. Menampilkan Ucapan dari Google Sheets
1. Hubungkan Google Form klien ke Google Sheets (**Responses → Link to Sheets**).
2. Di `js/rsvp-handler.js`, isi `WISHES_JSON_URL` dengan URL Web App Google Apps Script Anda dan tambahkan `?id=SPREADSHEET_ID` di belakangnya:
   ```js
   const WISHES_JSON_URL = "https://script.google.com/macros/s/.../exec?id=SPREADSHEET_ID_KLIEN";
   ```

### Langkah 4: Preview Lokal
Buka `index.html` melalui local server (misalnya ekstensi **Live Server** di VS Code atau `npx serve`) agar `fetch()` dan parameter URL berjalan normal.

### Langkah 5: Deploy ke Cloudflare Pages + R2
1. Upload folder `instawedding/` ke **Cloudflare Pages** (tanpa build command, output directory: `/`).
2. Jika menggunakan **Cloudflare R2**, upload seluruh foto ke bucket R2 publik dan tempelkan URL publiknya ke bagian `foto` di `js/client-config.js`.

### Langkah 6: Membuat Link Undangan untuk Tamu
Tambahkan parameter `?to=` di belakang URL undangan Anda:
- Satu tamu: `https://domainanda.com/?to=Budi+Santoso`
- Preview tema & mode tertentu: `https://domainanda.com/?tema=lavender-haze&mode=dark`
- Gabungan: `https://domainanda.com/?to=Budi+Santoso&tema=matcha-oat&mode=light`

---

## 4. Daftar Tema Warna

| Kode Tema | Nama Tema |
| :--- | :--- |
| `"ig-classic"` | Instagram Classic |
| `"matcha-oat"` | Matcha Oat |
| `"lavender-haze"` | Lavender Haze |
| `"y2k-cyber"` | Y2K Cyber |
| `"espresso-martini"` | Espresso Martini |
| `"butter-sky"` | Butter Sky |

Setiap tema mendukung `mode: "light"` dan `mode: "dark"`.

---

## 5. Tips & Troubleshooting
- **Ucapan tidak muncul dari Google Sheets:** Pastikan Google Apps Script sudah di-deploy sebagai Web App dengan akses *"Anyone"* dan `SPREADSHEET_ID` pada `WISHES_JSON_URL` sudah benar.
- **RSVP tidak masuk ke Google Form:** Pastikan `GOOGLE_FORM_URL` berakhiran `/formResponse` (bukan `/viewform`) dan `ENTRY_IDS` sesuai dengan urutan pertanyaan di Google Form.
- **Countdown tidak berjalan:** Pastikan `acara.tanggalUtama` menggunakan format ISO yang valid (`YYYY-MM-DDTHH:mm:ss`, contoh: `"2026-12-01T08:00:00"`).
- **Foto tidak muncul setelah deploy:** Periksa kembali path relatif di `foto` (perhatikan huruf besar/kecil nama file dan folder) atau pastikan URL Cloudflare R2 sudah bersifat publik.

/**
 * KONFIGURASI DATA KLIEN 2 — INSTAWEDDING
 * Cukup edit file ini untuk setiap klien baru (tidak perlu mengedit index.html).
 * Foto bisa menggunakan path lokal atau URL Cloudflare R2.
 */
window.CLIENT_CONFIG = {
    // 1. Tema & Mode Tampilan
    // Pilihan tema: "classic", "oat-pearl", "matcha-linen", "blue-aura", "persimmon-clay", "jade-mineral", "velvet-plum", "mocha-suede", "lilac-haze", "ballet-blush", "chrome-slate", "honey-amber"
    tema: "classic",
    // Pilihan mode: "light" atau "dark"
    mode: "light",

    // 2. Data Mempelai
    pasangan: {
        username: "nadia.fajar",
        panggilan: "Nadia & Fajar",
        bio: "💍 Wedding Invitation • 15 Mei 2031\n📍 Bandung & Yogyakarta\n✨ \"Growing old together, one day at a time.\"",
        wanita: {
            nama: "Nadia Kusuma Putri",
            username: "nadiakusuma",
            orangTua: "Putri dari Bp Hendra Wijaya & Ibu Sari Dewi",
            sosmed: {
                instagram: "https://instagram.com/",
                x: "https://x.com/",
                tiktok: "https://tiktok.com/",
                threads: "https://threads.net/",
                facebook: "https://facebook.com/"
            }
        },
        pria: {
            nama: "Fajar Pratama Putra",
            username: "fajarpratama",
            orangTua: "Putra dari Bp Bambang Sutrisno & Ibu Ratna Sari",
            sosmed: {
                instagram: "https://instagram.com/",
                x: "https://x.com/",
                tiktok: "https://tiktok.com/",
                threads: "https://threads.net/",
                facebook: "https://facebook.com/"
            }
        }
    },

    // 2b. Kutipan / Ayat
    kutipan: {
        arab: "رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ",
        terjemahan: "Ya Tuhan kami, anugerahkanlah kepada kami pasangan kami dan keturunan kami sebagai penyenang hati kami.",
        sumber: "QS. Al-Furqan Ayat 74"
    },

    // 3. Detail Acara & Tanggal Pernikahan
    acara: {
        tanggalUtama: "2031-05-15T09:00:00",
        zonaWaktu: "GMT+8", // Contoh: "GMT+7" (WIB), "GMT+8" (WITA), "GMT+9" (WIT), "GMT+1", "GMT-1"
        tanggalTeks: "15 Mei 2031",
        daftar: [
            {
                judul: "Akad Nikah",
                tanggal: "Kamis, 15 Mei 2031",
                jam: "09.00 - 11.00 WITA",
                lokasi: "Masjid Raya Baiturrahman",
                alamat: "Jl. Ahmad Yani No. 45, Denpasar, Bali",
                mapsUrl: "https://maps.google.com/?q=Denpasar+Bali"
            },
            {
                judul: "Resepsi Pernikahan",
                tanggal: "Kamis, 15 Mei 2031",
                jam: "13.00 - 16.00 WITA",
                lokasi: "The Apurva Ballroom",
                alamat: "Jl. Raya Nusa Dua Selatan No. 88, Badung, Bali",
                mapsUrl: "https://maps.google.com/?q=Nusa+Dua+Bali"
            }
        ]
    },

    // 3b. Dresscode (opsional - hapus/komentar jika tidak dipakai)
    dresscode: {
        judul: "Dresscode",
        deskripsi: "Kami mengundang Anda untuk mengenakan busana bernuansa warna berikut:",
        warna: [
            { nama: "Matcha", hex: "#8A9A5B" },
            { nama: "Oatmeal", hex: "#D8CFC4" },
            { nama: "Terracotta", hex: "#C26D53" },
            { nama: "Espresso", hex: "#4B3621" }
        ]
    },

    // 4. Perjalanan Cinta (Story)
    story: [
        {
            badge: "Pertemuan",
            tanggal: "Juni 2023",
            cerita: "Berawal dari proyek kolaborasi kampus di Yogyakarta, kami sering berdiskusi hingga akhirnya menjadi teman dekat."
        },
        {
            badge: "Lamaran",
            tanggal: "Oktober 2029",
            cerita: "Di hadapan keluarga besar kedua belah pihak, kami memantapkan niat untuk melangkah ke jenjang pernikahan."
        },
        {
            badge: "Hari Bahagia",
            tanggal: "15 Mei 2031",
            cerita: "Dengan penuh rasa syukur, kami mengundang Anda menjadi saksi awal babak baru kehidupan kami."
        }
    ],

    // 5. Tanda Kasih / Amplop Digital
    tandaKasih: {
        whatsappKonfirmasi: "6289876543210",
        rekening: [
            { bank: "BCA", nomor: "8899001122", atasNama: "Nadia Kusuma Putri" },
            { bank: "MANDIRI", nomor: "1330009988776", atasNama: "Fajar Pratama Putra" },
            { bank: "BNI", nomor: "0123456789", atasNama: "Nadia Kusuma Putri" },
            { bank: "BRI", nomor: "001101002233501", atasNama: "Fajar Pratama Putra" },
            { bank: "BSI", nomor: "7123456789", atasNama: "Nadia Kusuma Putri" },
            { bank: "CIMB", nomor: "701234567800", atasNama: "Fajar Pratama Putra" },
            { bank: "DANAMON", nomor: "003512345678", atasNama: "Nadia Kusuma Putri" },
            { bank: "OCBC", nomor: "102810012345", atasNama: "Fajar Pratama Putra" },
            { bank: "PERMATA", nomor: "4123456789", atasNama: "Nadia Kusuma Putri" },
            { bank: "GOPAY", nomor: "089876543210", atasNama: "Nadia Kusuma Putri" },
            { bank: "OVO", nomor: "089876543210", atasNama: "Fajar Pratama Putra" },
            { bank: "DANA", nomor: "089876543210", atasNama: "Nadia Kusuma Putri" },
            { bank: "SHOPEEPAY", nomor: "089876543210", atasNama: "Fajar Pratama Putra" }
        ],
        qris: {
            aktif: true,
            gambar: "./asset/dummy-qris.webp", // Ganti dengan path/URL gambar QRIS Anda
            nama: "Nadia & Fajar"
        },
        alamatKado: {
            penerima: "Nadia & Fajar",
            alamat: "Jl. Melati Indah No. 45, Bandung 40123",
            telepon: "0898-7654-3210"
        }
    },

    // 6. Daftar Foto
    // foto: {
    //     "cover": "./cover carosel/1.webp",
    //     "profil-avatar": "./cover carosel/19.webp",
    //     "thumbnailNavigasi": {
    //         "saveDate": "./cover carosel/19.webp",
    //         "mempelai": "./cover carosel/20.webp",
    //         "story": "./cover carosel/1.webp",
    //         "acara": "./cover carosel/4.webp",
    //         "galeri": "./cover carosel/9.webp",
    //         "rsvp": "./cover carosel/2.webp"
    //     },
    //     "mempelai-wanita": "./cover carosel/20.webp",
    //     "mempelai-pria": "./cover carosel/21.webp",
    //     "story-1": "./cover carosel/4.webp",
    //     "story-2": "./cover carosel/5.webp",
    //     "story-3": "./cover carosel/6.webp",
    //     "galeri": [
    //         "./cover carosel/9.webp",
    //         "./cover carosel/8.webp",
    //         "./cover carosel/7.webp",
    //         "./cover carosel/6.webp",
    //         "./cover carosel/5.webp",
    //         "./cover carosel/4.webp"
    //     ]
    // }
    foto: {
        "cover": "./asset/cover.webp",
        "profil-avatar": "./asset/galeri-2.webp",
        "thumbnailNavigasi": {
            "saveDate": "./asset/galeri-1.webp",
            "mempelai": "./asset/galeri-2.webp",
            "story": "./asset/galeri-3.webp",
            "acara": "./asset/galeri-4.webp",
            "galeri": "./asset/galeri-5.webp",
            "rsvp": "./asset/galeri-6.webp"
        },
        "mempelai-wanita": "./asset/wanita.webp",
        "mempelai-pria": "./asset/pria.webp",
        "story-1": "./asset/story-1.webp",
        "story-2": "./asset/story-2.webp",
        "story-3": "./asset/story-3.webp",
        "galeri": [
            "./asset/galeri-1.webp",
            "./asset/galeri-2.webp",
            "./asset/galeri-3.webp",
            "./asset/galeri-4.webp",
            "./asset/galeri-5.webp",
            "./asset/galeri-6.webp",
            "./asset/galeri-7.webp"
        ]
    }
};

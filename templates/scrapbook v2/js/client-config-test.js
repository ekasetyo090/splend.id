/**
 * KONFIGURASI DATA KLIEN — TESTING
 * Struktur sama persis dengan client-config.js dengan nilai berbeda.
 */
window.CLIENT_CONFIG = {
    // 1. Tema & Mode Tampilan
    // Pilihan tema: "classic", "oat-pearl", "matcha-linen", "blue-aura", "persimmon-clay", "jade-mineral", "velvet-plum", "mocha-suede", "lilac-haze", "ballet-blush", "chrome-slate", "honey-amber"
    tema: "jade-mineral",
    // Pilihan mode: "light" atau "dark"
    mode: "dark",

    // 2. Data Mempelai
    pasangan: {
        username: "alisha.rafi",
        panggilan: "Alisha & Rafi",
        bio: "💍 Wedding Invitation • 20 November 2027\n📍 Jakarta & Surabaya\n✨ \"Two souls, one journey forever.\"",
        wanita: {
            nama: "Alisha Rahma Putri",
            orangTua: "Putri dari Bp Ahmad Fauzi & Ibu Nurul Hidayah",
            sosmed: {
                instagram: "https://instagram.com/alisharahma",
                tiktok: "https://tiktok.com/@alisharahma",
                x: "https://x.com/alisharahma",
                threads: "https://threads.net/@alisharahma",
                facebook: "https://facebook.com/alisharahma"
            }
        },
        pria: {
            nama: "Rafi Aditya Pratama",
            orangTua: "Putra dari Bp Darmawan & Ibu Kartika Sari",
            sosmed: {
                instagram: "https://instagram.com/rafiaditya",
                tiktok: "https://tiktok.com/@rafiaditya",
                x: "https://x.com/rafiaditya",
                threads: "https://threads.net/@rafiaditya",
                facebook: "https://facebook.com/rafiaditya"
            }
        }
    },

    // 2b. Kutipan / Ayat
    kutipan: {
        arab: "وَمِنْ آيَاتِهِ أَنْ خَلَقَ لَكُمْ مِنْ أَنْفُسِكُمْ أَزْوَاجًا لِتَسْكُنُوا إِلَيْهَا وَجَعَلَ بَيْنَكُمْ مَوَدَّةً وَرَحْمَةً",
        terjemahan: "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan-pasangan dari jenismu sendiri, supaya kamu cenderung dan merasa tenteram kepadanya, dan dijadikan-Nya di antaramu rasa kasih dan sayang.",
        sumber: "QS. Ar-Rum Ayat 21"
    },

    // 3. Detail Acara & Tanggal Pernikahan
    acara: {
        tanggalUtama: "2027-11-20T08:00:00",
        zonaWaktu: "GMT+7",
        tanggalTeks: "20 November 2027",
        daftar: [
            {
                judul: "Akad Nikah",
                tanggal: "Sabtu, 20 November 2027",
                jam: "08.00 - 10.00 WIB",
                lokasi: "Masjid Istiqlal",
                alamat: "Jl. Taman Wijaya Kusuma, Pasar Baru, Jakarta Pusat",
                mapsUrl: "https://maps.google.com/?q=Masjid+Istiqlal+Jakarta"
            },
            {
                judul: "Resepsi Pernikahan",
                tanggal: "Sabtu, 20 November 2027",
                jam: "11.30 - 14.30 WIB",
                lokasi: "Hotel Indonesia Kempinski",
                alamat: "Jl. M.H. Thamrin No. 1, Menteng, Jakarta Pusat",
                mapsUrl: "https://maps.google.com/?q=Hotel+Indonesia+Kempinski+Jakarta"
            }
        ]
    },

    // 3b. Dresscode (Beri // di depan jika tidak dipakai)
    dresscode: {
        judul: "Dresscode",
        deskripsi: "Kami mengundang Bapak/Ibu/Saudara/i untuk mengenakan busana bernuansa berikut:",
        warna: [
            { nama: "Jade", hex: "#1f6e5c" },
            { nama: "Mint Mist", hex: "#dde8e4" },
            { nama: "Charcoal", hex: "#142622" }
        ]
    },

    // 4. Perjalanan Cinta (Story)
    story: [
        {
            badge: "Chapter 01 • Pertama Bertemu",
            tanggal: "14 Februari 2024",
            cerita: "Bertemu secara tidak sengaja di sebuah pameran seni di Jakarta Selatan. Obrolan singkat tentang karya favorit menjadi awal dari segalanya."
        },
        {
            badge: "Chapter 02 • Lamaran",
            tanggal: "18 April 2026",
            cerita: "Di hadapan kedua keluarga besar, kami mengikat janji untuk melangkah menuju jenjang pernikahan dengan penuh syukur."
        },
        {
            badge: "Chapter 03 • Menuju Pelaminan",
            tanggal: "20 November 2027",
            cerita: "Hari yang kami nantikan untuk memulai kehidupan baru bersama sebagai pasangan suami istri."
        }
    ],

    // 5. Tanda Kasih (Bank / E-Wallet Indonesia & Alamat Kado)
    tandaKasih: {
        whatsappKonfirmasi: "6281234567890",
        rekening: [
            { bank: "BRI", nomor: "012345678901234", atasNama: "Alisha Rahma Putri" },
            { bank: "BNI", nomor: "9876543210", atasNama: "Rafi Aditya Pratama" },
            { bank: "OVO", nomor: "081234567890", atasNama: "Alisha Rahma Putri" }
        ],
        qris: {
            aktif: true,
            gambar: "./cover carosel/dummy-qris.jpg",
            nama: "Alisha & Rafi"
        },
        alamatKado: {
            penerima: "Alisha & Rafi",
            alamat: "Jl. Kemang Raya No. 18, Jakarta Selatan 12730",
            telepon: "0812-3456-7890"
        }
    },

    // 6. Daftar Foto
    foto: {
        "cover": "./cover carosel/2.webp",
        "profil-avatar": "./cover carosel/3.webp",
        "thumbnailNavigasi": {
            "saveDate": "./cover carosel/2.webp",
            "mempelai": "./cover carosel/3.webp",
            "story": "./cover carosel/5.webp",
            "acara": "./cover carosel/6.webp",
            "galeri": "./cover carosel/7.webp",
            "rsvp": "./cover carosel/8.webp"
        },
        "mempelai-wanita": "./cover carosel/4.webp",
        "mempelai-pria": "./cover carosel/5.webp",
        "story-1": "./cover carosel/6.webp",
        "story-2": "./cover carosel/7.webp",
        "story-3": "./cover carosel/8.webp",
        "galeri": [
            "./cover carosel/7.webp",
            "./cover carosel/8.webp",
            "./cover carosel/9.webp",
            "./cover carosel/10.webp",
            "./cover carosel/11.webp",
            "./cover carosel/12.webp"
        ]
    }
};

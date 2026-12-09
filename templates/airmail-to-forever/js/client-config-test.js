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
        username: "alya.dimas",
        panggilan: "Alya & Dimas",
        bio: "💍 Wedding Invitation • 20 November 2027\n📍 Jakarta & Surabaya\n✨ \"Two souls, one journey in love.\"",
        wanita: {
            nama: "Alya Maharani",
            orangTua: "Putri dari Bp Agus Santoso & Ibu Dewi Anggraini",
            sosmed: {
                instagram: "https://instagram.com/",
                tiktok: "https://tiktok.com/",
                x: "https://x.com/",
                threads: "https://threads.net/",
                facebook: "https://facebook.com/"
            }
        },
        pria: {
            nama: "Dimas Saputra",
            orangTua: "Putra dari Bp Bambang Hermawan & Ibu Rina Marlina",
            sosmed: {
                instagram: "https://instagram.com/",
                tiktok: "https://tiktok.com/",
                x: "https://x.com/",
                threads: "https://threads.net/",
                facebook: "https://facebook.com/"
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
                jam: "11.00 - 14.00 WIB",
                lokasi: "Hotel Mulia Senayan",
                alamat: "Jl. Asia Afrika, Senayan, Jakarta Pusat",
                mapsUrl: "https://maps.google.com/?q=Hotel+Mulia+Senayan+Jakarta"
            }
        ]
    },

    // 3b. Dresscode (Beri // di depan jika tidak dipakai)
    dresscode: {
        judul: "Dresscode",
        deskripsi: "Kami mengundang Bapak/Ibu/Saudara/i untuk mengenakan busana bernuansa berikut:",
        warna: [
            { nama: "Jade", hex: "#3d7a6c" },
            { nama: "Ivory", hex: "#f5f5f0" },
            { nama: "Charcoal", hex: "#2b302e" }
        ]
    },

    // 4. Perjalanan Cinta (Story)
    story: [
        {
            badge: "Chapter 01 • Awal Bertemu",
            tanggal: "14 Februari 2024",
            cerita: "Bertemu pertama kali di sebuah pameran seni di Jakarta. Percakapan singkat tentang lukisan favorit menjadi awal kedekatan kami."
        },
        {
            badge: "Chapter 02 • Lamaran",
            tanggal: "05 Mei 2026",
            cerita: "Dengan penuh keyakinan dan restu dari kedua keluarga besar, kami resmi mengikat janji dalam acara lamaran sederhana."
        },
        {
            badge: "Chapter 03 • Menuju Pelaminan",
            tanggal: "20 November 2027",
            cerita: "Hari yang kami nantikan untuk memulai lembaran baru sebagai pasangan suami istri."
        }
    ],

    // 5. Tanda Kasih (Bank / E-Wallet Indonesia & Alamat Kado)
    tandaKasih: {
        whatsappKonfirmasi: "6281234567890",
        rekening: [
            { bank: "BNI", nomor: "0123456789", atasNama: "Alya Maharani" },
            { bank: "BRI", nomor: "987654321012345", atasNama: "Dimas Saputra" },
            { bank: "OVO", nomor: "081234567890", atasNama: "Alya Maharani" }
        ],
        qris: {
            aktif: true,
            gambar: "./cover carosel/dummy-qris.jpg",
            nama: "Alya & Dimas"
        },
        alamatKado: {
            penerima: "Alya & Dimas",
            alamat: "Jl. Kemang Raya No. 18, Jakarta Selatan 12730",
            telepon: "0812-3456-7890"
        }
    },

    // 6. Daftar Foto
    foto: {
        "cover": "./cover carosel/10.webp",
        "profil-avatar": "./cover carosel/11.webp",
        "thumbnailNavigasi": {
            "saveDate": "./cover carosel/10.webp",
            "mempelai": "./cover carosel/12.webp",
            "story": "./cover carosel/13.webp",
            "acara": "./cover carosel/14.webp",
            "galeri": "./cover carosel/15.webp",
            "rsvp": "./cover carosel/16.webp"
        },
        "mempelai-wanita": "./cover carosel/12.webp",
        "mempelai-pria": "./cover carosel/13.webp",
        "story-1": "./cover carosel/14.webp",
        "story-2": "./cover carosel/15.webp",
        "story-3": "./cover carosel/16.webp",
        "galeri": [
            "./cover carosel/7.webp",
            "./cover carosel/8.webp",
            "./cover carosel/10.webp",
            "./cover carosel/11.webp",
            "./cover carosel/17.webp",
            "./cover carosel/18.webp"
        ]
    }
};

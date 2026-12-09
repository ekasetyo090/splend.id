/**
 * KONFIGURASI DATA KLIEN — TESTING
 * Struktur sama persis dengan client-config.js dengan nilai berbeda.
 */
window.CLIENT_CONFIG = {
    // 1. Tema & Mode Tampilan
    // Pilihan tema: "classic", "oat-pearl", "matcha-linen", "blue-aura", "persimmon-clay", "jade-mineral", "velvet-plum", "mocha-suede", "lilac-haze", "ballet-blush", "chrome-slate", "honey-amber"
    tema: "matcha-linen",
    // Pilihan mode: "light" atau "dark"
    mode: "dark",

    // 2. Data Mempelai
    pasangan: {
        username: "alisha.rafi",
        panggilan: "Alisha & Rafi",
        bio: "💍 Wedding Invitation • 20 Desember 2027\n📍 Jakarta & Surabaya\n✨ \"Two souls, one flight to forever.\"",
        wanita: {
            nama: "Alisha Rahma Putri",
            orangTua: "Putri dari Bp Ahmad Fauzi & Ibu Nurul Hidayah",
            sosmed: {
                instagram: "https://instagram.com/",
                tiktok: "https://tiktok.com/",
                x: "https://x.com/",
                threads: "https://threads.net/",
                facebook: "https://facebook.com/"
            }
        },
        pria: {
            nama: "Rafi Mahendra Putra",
            orangTua: "Putra dari Bp Bambang Susilo & Ibu Dewi Sartika",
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
        tanggalUtama: "2027-12-20T08:30:00",
        zonaWaktu: "GMT+7",
        tanggalTeks: "20 Desember 2027",
        daftar: [
            {
                judul: "Akad Nikah",
                tanggal: "Senin, 20 Desember 2027",
                jam: "08.30 - 10.30 WIB",
                lokasi: "Masjid Agung Al-Azhar",
                alamat: "Jl. Sisingamangaraja No. 1, Kebayoran Baru, Jakarta Selatan",
                mapsUrl: "https://maps.google.com/?q=Masjid+Agung+Al+Azhar+Jakarta"
            },
            {
                judul: "Resepsi Pernikahan",
                tanggal: "Senin, 20 Desember 2027",
                jam: "11.30 - 14.30 WIB",
                lokasi: "Balai Kartini Jakarta",
                alamat: "Jl. Gatot Subroto Kav. 37, Kuningan, Jakarta Selatan",
                mapsUrl: "https://maps.google.com/?q=Balai+Kartini+Jakarta"
            }
        ]
    },

    // 3b. Dresscode (Beri // di depan jika tidak dipakai)
    dresscode: {
        judul: "Dresscode",
        deskripsi: "Kami mengundang Bapak/Ibu/Saudara/i untuk mengenakan busana bernuansa berikut:",
        warna: [
            { nama: "Sage", hex: "#8fbc84" },
            { nama: "Ivory", hex: "#f5f3eb" },
            { nama: "Charcoal", hex: "#2f3630" }
        ]
    },

    // 4. Perjalanan Cinta (Story)
    story: [
        {
            badge: "Chapter 01 • Pertemuan",
            tanggal: "14 Februari 2024",
            cerita: "Bertemu pertama kali dalam proyek kolaborasi arsitektur di Jakarta yang mempertemukan dua sudut pandang berbeda."
        },
        {
            badge: "Chapter 02 • Lamaran",
            tanggal: "12 Juli 2026",
            cerita: "Dengan doa dan restu kedua keluarga besar, kami resmi mengikat janji untuk melangkah ke jenjang pernikahan."
        },
        {
            badge: "Chapter 03 • Pernikahan",
            tanggal: "20 Desember 2027",
            cerita: "Hari istimewa di mana kami memulai perjalanan hidup baru bersama dalam ikatan suci pernikahan."
        }
    ],

    // 5. Tanda Kasih (Bank / E-Wallet Indonesia & Alamat Kado)
    tandaKasih: {
        whatsappKonfirmasi: "6281234567890",
        rekening: [
            { bank: "BCA", nomor: "1234567890", atasNama: "Alisha Rahma Putri" },
            { bank: "MANDIRI", nomor: "9876543210123", atasNama: "Rafi Mahendra Putra" },
            { bank: "OVO", nomor: "081234567890", atasNama: "Alisha Rahma Putri" }
        ],
        qris: {
            aktif: true,
            gambar: "./cover carosel/dummy-qris.jpg",
            nama: "Alisha & Rafi"
        },
        alamatKado: {
            penerima: "Alisha & Rafi",
            alamat: "Jl. Kemang Raya No. 88, Jakarta Selatan 12730",
            telepon: "0812-3456-7890"
        }
    },

    // 6. Daftar Foto
    foto: {
        "cover": "./cover carosel/7.webp",
        "profil-avatar": "./cover carosel/7.webp",
        "thumbnailNavigasi": {
            "saveDate": "./cover carosel/7.webp",
            "mempelai": "./cover carosel/8.webp",
            "story": "./cover carosel/11.webp",
            "acara": "./cover carosel/12.webp",
            "galeri": "./cover carosel/13.webp",
            "rsvp": "./cover carosel/10.webp"
        },
        "mempelai-wanita": "./cover carosel/8.webp",
        "mempelai-pria": "./cover carosel/10.webp",
        "story-1": "./cover carosel/11.webp",
        "story-2": "./cover carosel/12.webp",
        "story-3": "./cover carosel/13.webp",
        "galeri": [
            "./cover carosel/7.webp",
            "./cover carosel/8.webp",
            "./cover carosel/10.webp",
            "./cover carosel/11.webp",
            "./cover carosel/12.webp",
            "./cover carosel/13.webp"
        ]
    }
};

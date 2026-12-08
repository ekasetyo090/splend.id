/**
 * KONFIGURASI DATA KLIEN — TESTING
 * Struktur sama persis dengan client-config.js dengan nilai berbeda.
 */
window.CLIENT_CONFIG = {
    // 1. Tema & Mode Tampilan
    // Pilihan tema: "classic", "oat-pearl", "matcha-linen", "blue-aura", "persimmon-clay",
    //               "jade-mineral", "velvet-plum", "mocha-suede", "lilac-haze",
    //               "ballet-blush", "chrome-slate", "honey-amber"
    tema: "velvet-plum",
    // Pilihan mode: "light" atau "dark"
    mode: "dark",

    // 2. Data Mempelai
    pasangan: {
        username: "aulia.dimas",
        panggilan: "Aulia & Dimas",
        bio: "💍 Wedding Invitation • 20 November 2027\n📍 Jakarta & Surabaya\n✨ \"Two souls, one timeless journey.\"",
        wanita: {
            nama: "Aulia Rahmawati",
            orangTua: "Putri dari Bp Ahmad Fauzi & Ibu Siti Aminah",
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
            orangTua: "Putra dari Bp Hendro Saputra & Ibu Dewi Kartika",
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
        terjemahan: "Dan di antara tanda-tanda (kebesaran)-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu cenderung dan merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.",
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
                lokasi: "Masjid Agung Al-Azhar",
                alamat: "Jl. Sisingamangaraja, Kebayoran Baru, Jakarta Selatan",
                mapsUrl: "https://maps.google.com/?q=Masjid+Agung+Al+Azhar+Jakarta"
            },
            {
                judul: "Resepsi Pernikahan",
                tanggal: "Sabtu, 20 November 2027",
                jam: "11.00 - 14.00 WIB",
                lokasi: "The Ritz-Carlton Jakarta",
                alamat: "Jl. DR. Ide Anak Agung Gde Agung, Kuningan, Jakarta Selatan",
                mapsUrl: "https://maps.google.com/?q=The+Ritz+Carlton+Jakarta+Mega+Kuningan"
            }
        ]
    },

    // 3b. Dresscode (Beri // di depan jika tidak dipakai)
    dresscode: {
        judul: "Dresscode",
        deskripsi: "Kami mengundang Bapak/Ibu/Saudara/i untuk mengenakan busana bernuansa berikut:",
        warna: [
            { nama: "Burgundy", hex: "#6d2932" },
            { nama: "Champagne", hex: "#e2c792" },
            { nama: "Charcoal", hex: "#2b2b2b" }
        ]
    },

    // 4. Perjalanan Cinta (Story)
    story: [
        {
            badge: "Chapter 01 • Pertemuan",
            tanggal: "14 Februari 2024",
            cerita: "Berawal dari proyek kolaborasi di kantor yang sama, obrolan singkat berubah menjadi cerita panjang setiap akhir pekan."
        },
        {
            badge: "Chapter 02 • Lamaran",
            tanggal: "12 Desember 2026",
            cerita: "Di hadapan kedua keluarga besar, kami mengikat janji pertunangan sebagai langkah awal menuju pelaminan."
        },
        {
            badge: "Chapter 03 • Akad & Resepsi",
            tanggal: "20 November 2027",
            cerita: "Hari yang kami nantikan untuk memulai babak baru kehidupan bersama dalam ikatan suci pernikahan."
        }
    ],

    // 5. Tanda Kasih (Bank / E-Wallet Indonesia & Alamat Kado)
    tandaKasih: {
        whatsappKonfirmasi: "6281234567890",
        rekening: [
            { bank: "BRI", nomor: "001122334455667", atasNama: "Aulia Rahmawati" },
            { bank: "BNI", nomor: "9988776655", atasNama: "Dimas Saputra" },
            { bank: "OVO", nomor: "081234567890", atasNama: "Aulia Rahmawati" }
        ],
        qris: {
            aktif: true,
            gambar: "./asset/dummy-qris.webp",
            nama: "Aulia & Dimas"
        },
        alamatKado: {
            penerima: "Aulia & Dimas",
            alamat: "Jl. Kemang Raya No. 88, Jakarta Selatan 12730",
            telepon: "0812-3456-7890"
        }
    },

    // 6. Daftar Foto
    foto: {
        "cover": "./asset/galeri-1.webp",
        "profil-avatar": "./asset/cover.webp",
        "thumbnailNavigasi": {
            "saveDate": "./asset/galeri-6.webp",
            "mempelai": "./asset/galeri-5.webp",
            "story": "./asset/galeri-4.webp",
            "acara": "./asset/galeri-3.webp",
            "galeri": "./asset/galeri-2.webp",
            "rsvp": "./asset/galeri-1.webp"
        },
        "mempelai-wanita": "./asset/wanita.webp",
        "mempelai-pria": "./asset/pria.webp",
        "story-1": "./asset/story-3.webp",
        "story-2": "./asset/story-2.webp",
        "story-3": "./asset/story-1.webp",
        "galeri": [
            "./asset/galeri-7.webp",
            "./asset/galeri-6.webp",
            "./asset/galeri-5.webp",
            "./asset/galeri-4.webp",
            "./asset/galeri-3.webp",
            "./asset/galeri-2.webp",
            "./asset/galeri-1.webp"
        ]
    }
};

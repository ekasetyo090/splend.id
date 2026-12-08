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
        username: "clara.dimas",
        panggilan: "Clara & Dimas",
        bio: "💍 Wedding Invitation • 20 November 2027\n📍 Jakarta & Surabaya\n✨ \"Two hearts, one editorial story.\"",
        wanita: {
            nama: "Clara Natasha Putri",
            orangTua: "Putri dari Bp Arifin Putra & Ibu Maya Sari",
            sosmed: {
                instagram: "https://instagram.com/",
                tiktok: "https://tiktok.com/",
                x: "https://x.com/",
                threads: "https://threads.net/",
                facebook: "https://facebook.com/"
            }
        },
        pria: {
            nama: "Dimas Aditya Pratama",
            orangTua: "Putra dari Bp Suryo Pratama & Ibu Dewi Anggraini",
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
        terjemahan: "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya, dan dijadikan-Nya di antaramu rasa kasih dan sayang.",
        sumber: "QS. Ar-Rum Ayat 21"
    },

    // 3. Detail Acara & Tanggal Pernikahan
    acara: {
        tanggalUtama: "2027-11-20T09:00:00",
        zonaWaktu: "GMT+7", // Contoh: "GMT+7" (WIB), "GMT+8" (WITA), "GMT+9" (WIT), atau "GMT-1"
        tanggalTeks: "20 November 2027",
        daftar: [
            {
                judul: "Akad Nikah",
                tanggal: "Sabtu, 20 November 2027",
                jam: "09.00 - 11.00 WIB",
                lokasi: "Masjid Agung Al-Azhar",
                alamat: "Jl. Sisingamangaraja, Kebayoran Baru, Jakarta Selatan",
                mapsUrl: "https://maps.google.com/?q=Masjid+Agung+Al+Azhar+Jakarta"
            },
            {
                judul: "Resepsi Pernikahan",
                tanggal: "Sabtu, 20 November 2027",
                jam: "19.00 - 21.30 WIB",
                lokasi: "The Langham Jakarta",
                alamat: "District 8, SCBD Lot 28, Jakarta Selatan",
                mapsUrl: "https://maps.google.com/?q=The+Langham+Jakarta"
            }
        ]
    },

    // 3b. Dresscode (Beri // di depan jika tidak dipakai)
    dresscode: {
        judul: "Dresscode",
        deskripsi: "Kami mengundang Bapak/Ibu/Saudara/i untuk mengenakan busana bernuansa berikut:",
        warna: [
            { nama: "Velvet Plum", hex: "#6e2658" },
            { nama: "Champagne", hex: "#e8dcc8" },
            { nama: "Noir", hex: "#1a1816" }
        ]
    },

    // 4. Perjalanan Cinta (Story)
    story: [
        {
            badge: "Chapter 01 • Jakarta",
            tanggal: "14 Februari 2024",
            cerita: "Pertemuan pertama di sebuah pameran seni di Jakarta Selatan. Obrolan singkat tentang fotografi berubah menjadi percakapan panjang."
        },
        {
            badge: "Chapter 02 • Lamaran",
            tanggal: "10 Januari 2027",
            cerita: "Di hadapan keluarga besar, kami mengikat janji untuk melangkah ke jenjang pernikahan."
        },
        {
            badge: "Chapter 03 • Hari Bahagia",
            tanggal: "20 November 2027",
            cerita: "Babak baru kami dimulai sebagai pasangan suami istri."
        }
    ],

    // 5. Tanda Kasih (Bank / E-Wallet Indonesia & Alamat Kado)
    tandaKasih: {
        whatsappKonfirmasi: "6281234567890",
        rekening: [
            { bank: "BCA", nomor: "1234567890", atasNama: "Clara Natasha Putri" },
            { bank: "MANDIRI", nomor: "0987654321098", atasNama: "Dimas Aditya Pratama" },
            { bank: "OVO", nomor: "081234567890", atasNama: "Clara Natasha Putri" }
        ],
        qris: {
            aktif: true,
            gambar: "./cover carosel/dummy-qris.jpg",
            nama: "Clara & Dimas"
        },
        alamatKado: {
            penerima: "Clara & Dimas",
            alamat: "Jl. Senopati No. 88, Kebayoran Baru, Jakarta Selatan 12190",
            telepon: "0812-3456-7890"
        }
    },

    // 6. Daftar Foto
    foto: {
        "cover": "./cover carosel/19.webp",
        "profil-avatar": "./cover carosel/19.webp",
        "mempelai-wanita": "./cover carosel/20.webp",
        "mempelai-pria": "./cover carosel/21.webp",
        "story-1": "./cover carosel/1.webp",
        "story-2": "./cover carosel/4.webp",
        "story-3": "./cover carosel/9.webp",
        "thumbnailNavigasi": {
            "saveDate": "./cover carosel/19.webp",
            "mempelai": "./cover carosel/20.webp",
            "story": "./cover carosel/1.webp",
            "acara": "./cover carosel/4.webp",
            "galeri": "./cover carosel/9.webp",
            "rsvp": "./cover carosel/2.webp"
        },
        "galeri": [
            "./cover carosel/1.webp",
            "./cover carosel/2.webp",
            "./cover carosel/3.webp",
            "./cover carosel/4.webp",
            "./cover carosel/5.webp",
            "./cover carosel/6.webp"
        ]
    }
};

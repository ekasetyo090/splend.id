/**
 * KONFIGURASI DATA KLIEN 2 — TESTING
 * Struktur sama persis dengan client-config.js dengan nilai berbeda.
 */
window.CLIENT_CONFIG = {
    // 1. Tema & Mode Tampilan
    // Pilihan tema: "classic", "oat-pearl", "matcha-linen", "blue-aura", "persimmon-clay",
    //               "jade-mineral", "velvet-plum", "mocha-suede", "lilac-haze",
    //               "ballet-blush", "chrome-slate", "honey-amber"
    tema: "honey-amber",
    // Pilihan mode: "light" atau "dark"
    mode: "light",

    // 2. Data Mempelai
    pasangan: {
        username: "nadia.kevin",
        panggilan: "Nadia & Kevin",
        bio: "💍 Wedding Invitation • 15 Agustus 2027\n📍 Bandung & Yogyakarta\n✨ \"Growing together in love and grace.\"",
        wanita: {
            nama: "Nadia Kusuma Putri",
            orangTua: "Putri dari Bp Hendra Kusuma & Ibu Ratna Dewi",
            sosmed: {
                instagram: "https://instagram.com/",
                tiktok: "https://tiktok.com/",
                x: "https://x.com/",
                threads: "https://threads.net/",
                facebook: "https://facebook.com/"
            }
        },
        pria: {
            nama: "Kevin Pratama Wijaya",
            orangTua: "Putra dari Bp Budi Wijaya & Ibu Sari Lestari",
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
        arab: "رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ وَاجْعَلْنَا لِلْمُتَّقِينَ إِمَامًا",
        terjemahan: "Ya Tuhan kami, anugerahkanlah kepada kami pasangan kami dan keturunan kami sebagai penyenang hati (kami), dan jadikanlah kami pemimpin bagi orang-orang yang bertakwa.",
        sumber: "QS. Al-Furqan Ayat 74"
    },

    // 3. Detail Acara & Tanggal Pernikahan
    acara: {
        tanggalUtama: "2027-08-15T09:00:00",
        zonaWaktu: "GMT+8", // Contoh: "GMT+7" (WIB), "GMT+8" (WITA), "GMT+9" (WIT), atau "GMT-1"
        tanggalTeks: "15 Agustus 2027",
        daftar: [
            {
                judul: "Akad Nikah",
                tanggal: "Minggu, 15 Agustus 2027",
                jam: "09.00 - 11.00 WITA",
                lokasi: "Masjid Salman ITB",
                alamat: "Jl. Ganesa No. 7, Coblong, Kota Bandung",
                mapsUrl: "https://maps.google.com/?q=Masjid+Salman+ITB+Bandung"
            },
            {
                judul: "Resepsi Pernikahan",
                tanggal: "Minggu, 15 Agustus 2027",
                jam: "12.00 - 15.00 WITA",
                lokasi: "The Trans Luxury Hotel",
                alamat: "Jl. Gatot Subroto No. 289, Kota Bandung",
                mapsUrl: "https://maps.google.com/?q=The+Trans+Luxury+Hotel+Bandung"
            }
        ]
    },

    // 3b. Dresscode (Beri // di depan jika tidak dipakai)
    dresscode: {
        judul: "Dresscode",
        deskripsi: "Kami mengundang Bapak/Ibu/Saudara/i untuk mengenakan busana bernuansa berikut:",
        warna: [
            { nama: "Matcha", hex: "#7a9474" },
            { nama: "Oat Cream", hex: "#efe9dc" },
            { nama: "Espresso", hex: "#4a3b32" }
        ]
    },

    // 4. Perjalanan Cinta (Story)
    story: [
        {
            badge: "Chapter 01 • Kampus",
            tanggal: "10 September 2023",
            cerita: "Pertama kali bertemu di acara komunitas desain kampus. Dari sekadar diskusi tugas, berlanjut menjadi teman ngopi sore."
        },
        {
            badge: "Chapter 02 • Komitmen",
            tanggal: "22 Juni 2025",
            cerita: "Setelah melewati berbagai cerita suka dan duka, kami memutuskan untuk melangkah lebih serius dengan restu kedua keluarga."
        },
        {
            badge: "Chapter 03 • Hari Bahagia",
            tanggal: "15 Agustus 2027",
            cerita: "Hari di mana kami resmi mengikat janji suci untuk memulai babak baru kehidupan bersama."
        }
    ],

    // 5. Tanda Kasih (Bank / E-Wallet Indonesia & Alamat Kado)
    tandaKasih: {
        whatsappKonfirmasi: "6289876543210",
        rekening: [
            { bank: "BCA", nomor: "8899001122", atasNama: "Nadia Kusuma Putri" },
            { bank: "MANDIRI", nomor: "1122334455667", atasNama: "Kevin Pratama Wijaya" },
            { bank: "BRI", nomor: "001122334455667", atasNama: "Nadia Kusuma Putri" },
            { bank: "BNI", nomor: "0123456789", atasNama: "Kevin Pratama Wijaya" },
            { bank: "BSI", nomor: "7001234567", atasNama: "Nadia Kusuma Putri" },
            { bank: "CIMB", nomor: "701122334455", atasNama: "Kevin Pratama Wijaya" },
            { bank: "DANAMON", nomor: "3511223344", atasNama: "Nadia Kusuma Putri" },
            { bank: "OCBC", nomor: "145800112233", atasNama: "Kevin Pratama Wijaya" },
            { bank: "PERMATA", nomor: "4122334455", atasNama: "Nadia Kusuma Putri" },
            { bank: "GOPAY", nomor: "089876543210", atasNama: "Nadia Kusuma Putri" },
            { bank: "OVO", nomor: "081234567890", atasNama: "Kevin Pratama Wijaya" },
            { bank: "DANA", nomor: "089876543210", atasNama: "Nadia Kusuma Putri" },
            { bank: "SHOPEEPAY", nomor: "081234567890", atasNama: "Kevin Pratama Wijaya" }
        ],
        qris: {
            aktif: true,
            gambar: "./asset/dummy-qris.webp",
            nama: "Nadia & Kevin"
        },
        alamatKado: {
            penerima: "Nadia & Kevin",
            alamat: "Jl. Dago Pakar Barat No. 45, Bandung 40198",
            telepon: "0898-7654-3210"
        }
    },

    // 6. Daftar Foto
    // foto: {
    //     "cover": "./cover carosel/19.webp",
    //     "profil-avatar": "./cover carosel/19.webp",
    //     "mempelai-wanita": "./cover carosel/20.webp",
    //     "mempelai-pria": "./cover carosel/21.webp",
    //     "story-1": "./cover carosel/1.webp",
    //     "story-2": "./cover carosel/4.webp",
    //     "story-3": "./cover carosel/9.webp",
    //     "thumbnailNavigasi": {
    //         "saveDate": "./cover carosel/19.webp",
    //         "mempelai": "./cover carosel/20.webp",
    //         "story": "./cover carosel/1.webp",
    //         "acara": "./cover carosel/4.webp",
    //         "galeri": "./cover carosel/9.webp",
    //         "rsvp": "./cover carosel/2.webp"
    //     },
    //     "galeri": [
    //         "./cover carosel/1.webp",
    //         "./cover carosel/2.webp",
    //         "./cover carosel/3.webp",
    //         "./cover carosel/4.webp",
    //         "./cover carosel/5.webp",
    //         "./cover carosel/6.webp"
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

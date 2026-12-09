/**
 * KONFIGURASI DATA KLIEN TEST — INSTAWEDDING
 * File ini memiliki struktur yang sama persis dengan client-config.js dengan value berbeda untuk keperluan testing.
 */
window.CLIENT_CONFIG = {
    // 1. Tema & Mode Tampilan
    // Pilihan tema: "classic", "oat-pearl", "matcha-linen", "blue-aura", "persimmon-clay", "jade-mineral", "velvet-plum", "mocha-suede", "lilac-haze", "ballet-blush", "chrome-slate", "honey-amber"
    tema: "velvet-plum",
    // Pilihan mode: "light" atau "dark"
    mode: "light",

    // 2. Data Mempelai
    pasangan: {
        username: "clara.dimas",
        panggilan: "Clara & Dimas",
        bio: "💍 Wedding Invitation • 20 Agustus 2028\n📍 Jakarta & Surabaya\n✨ \"Two souls, one journey forever.\"",
        wanita: {
            nama: "Clara Anastasia",
            username: "claraanastasia",
            orangTua: "Putri dari Bp Arifin Hakim & Ibu Melani Putri",
            sosmed: {
                instagram: "https://instagram.com/claraanastasia",
                x: "https://x.com/claraanastasia",
                tiktok: "https://tiktok.com/@claraanastasia",
                threads: "https://threads.net/@claraanastasia",
                facebook: "https://facebook.com/claraanastasia"
            }
        },
        pria: {
            nama: "Dimas Mahendra",
            username: "dimasmahendra",
            orangTua: "Putra dari Bp Suryadi & Ibu Kartika Sari",
            sosmed: {
                instagram: "https://instagram.com/dimasmahendra",
                x: "https://x.com/dimasmahendra",
                tiktok: "https://tiktok.com/@dimasmahendra",
                threads: "https://threads.net/@dimasmahendra",
                facebook: "https://facebook.com/dimasmahendra"
            }
        }
    },

    // 2b. Kutipan / Ayat
    kutipan: {
        arab: "وَمِنْ آيَاتِهِ أَنْ خَلَقَ لَكُمْ مِنْ أَنْفُسِكُمْ أَزْوَاجًا لِتَسْكُنُوا إِلَيْهَا",
        terjemahan: "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.",
        sumber: "QS. Ar-Rum Ayat 21"
    },

    // 3. Detail Acara & Tanggal Pernikahan
    acara: {
        tanggalUtama: "2028-08-20T10:00:00",
        zonaWaktu: "GMT+7",
        tanggalTeks: "20 Agustus 2028",
        daftar: [
            {
                judul: "Pemberkatan / Akad",
                tanggal: "Minggu, 20 Agustus 2028",
                jam: "10.00 - 12.00 WIB",
                lokasi: "Glass House Kemang",
                alamat: "Jl. Kemang Raya No. 12, Jakarta Selatan",
                mapsUrl: "https://maps.google.com/?q=Kemang+Jakarta+Selatan"
            },
            {
                judul: "Resepsi Malam",
                tanggal: "Minggu, 20 Agustus 2028",
                jam: "18.30 - 21.00 WIB",
                lokasi: "Grand Ballroom Hotel Mulia",
                alamat: "Jl. Asia Afrika Senayan, Jakarta Pusat",
                mapsUrl: "https://maps.google.com/?q=Hotel+Mulia+Senayan+Jakarta"
            }
        ]
    },

    // 3b. Dresscode (opsional - hapus/komentar jika tidak dipakai)
    dresscode: {
        judul: "Dresscode",
        deskripsi: "Kami mengundang Anda untuk mengenakan busana bernuansa warna berikut:",
        warna: [
            { nama: "Sage", hex: "#7D9B76" },
            { nama: "Ivory", hex: "#F8F4EC" },
            { nama: "Champagne", hex: "#E5D3B3" },
            { nama: "Charcoal", hex: "#2F353B" }
        ]
    },

    // 4. Perjalanan Cinta (Story)
    story: [
        {
            badge: "Awal Kenal",
            tanggal: "Februari 2024",
            cerita: "Pertama kali bertemu di sebuah pameran seni di Jakarta dan langsung nyambung berbicara tentang musik serta kopi."
        },
        {
            badge: "Tunangan",
            tanggal: "Desember 2027",
            cerita: "Momen hangat bersama kedua keluarga besar saat mengikat janji menuju hari pernikahan."
        },
        {
            badge: "Menuju Pelaminan",
            tanggal: "20 Agustus 2028",
            cerita: "Kami siap memulai babak baru dan berharap kehadiran serta doa restu dari Anda semua."
        }
    ],

    // 5. Tanda Kasih / Amplop Digital
    tandaKasih: {
        whatsappKonfirmasi: "6281234567890",
        rekening: [
            { bank: "BCA", nomor: "1122334455", atasNama: "Clara Anastasia" },
            { bank: "BNI", nomor: "0099887766", atasNama: "Dimas Mahendra" },
            { bank: "OVO", nomor: "081234567890", atasNama: "Clara Anastasia" }
        ],
        qris: {
            aktif: true,
            gambar: "./asset/dummy-qris.webp",
            nama: "Clara & Dimas"
        },
        alamatKado: {
            penerima: "Clara & Dimas",
            alamat: "Jl. Dharmawangsa VIII No. 19, Kebayoran Baru, Jakarta Selatan 12160",
            telepon: "0812-3456-7890"
        }
    },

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

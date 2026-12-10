import {
  InvitationDataSchema,
  type InvitationData,
} from "@/core/schemas/invitation";

export const TEMPLATE_IDS = [
  "the-wedding-times",
  "airmail-to-forever",
  "boarding-pass",
  "full-foto",
  "instawedding",
  "scrapbook-v2",
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

export interface TemplateMetadata {
  id: TemplateId;
  name: string;
  category: string;
  description: string;
  thumbnailUrl: string;
  sortOrder: number;
  defaultTheme: string;
  defaultMode: "light" | "dark";
}

export interface TemplateDefinition extends TemplateMetadata {
  dummyData: InvitationData;
}

function createBaseDummyData(overrides: {
  title: string;
  openingQuote: string;
  groomFullName: string;
  groomNickName: string;
  groomParents: string;
  groomInstagram: string;
  brideFullName: string;
  brideNickName: string;
  brideParents: string;
  brideInstagram: string;
  dateIso: string;
  venue1: string;
  address1: string;
  venue2: string;
  address2: string;
  shippingAddress: string;
}): InvitationData {
  return InvitationDataSchema.parse({
    meta: {
      title: overrides.title,
      openingQuote: overrides.openingQuote,
    },
    couple: {
      groom: {
        fullName: overrides.groomFullName,
        nickName: overrides.groomNickName,
        parentsInfo: overrides.groomParents,
        instagram: overrides.groomInstagram,
      },
      bride: {
        fullName: overrides.brideFullName,
        nickName: overrides.brideNickName,
        parentsInfo: overrides.brideParents,
        instagram: overrides.brideInstagram,
      },
    },
    events: [
      {
        title: "Akad Nikah",
        dateIso: overrides.dateIso,
        startTime: "08:00 WIB",
        endTime: "10:00 WIB",
        venueName: overrides.venue1,
        address: overrides.address1,
        mapsUrl: "https://maps.google.com/?q=Masjid+Istiqlal+Jakarta",
      },
      {
        title: "Resepsi Pernikahan",
        dateIso: overrides.dateIso,
        startTime: "11:00 WIB",
        endTime: "14:00 WIB",
        venueName: overrides.venue2,
        address: overrides.address2,
        mapsUrl: "https://maps.google.com/?q=The+Dharmawangsa+Jakarta",
      },
    ],
    gallery: [],
    stories: [
      {
        year: "2023",
        title: "Pertama Bertemu",
        description:
          "Pertama kali bertemu di acara komunitas kreatif. Dari obrolan singkat tentang buku dan kopi, kami mulai sering bertukar cerita.",
      },
      {
        year: "2025",
        title: "Langkah Serius",
        description:
          "Setelah melalui berbagai cerita suka dan duka, kami memutuskan untuk melangkah lebih serius dengan restu kedua keluarga.",
      },
      {
        year: "2027",
        title: "Hari Bahagia",
        description:
          "Hari di mana kami resmi mengikat janji suci untuk memulai babak baru kehidupan bersama selamanya.",
      },
    ],
    gifts: {
      enabled: true,
      accounts: [
        {
          bankOrWallet: "BCA",
          accountNumber: "8899001122",
          accountHolder: overrides.brideFullName,
        },
        {
          bankOrWallet: "MANDIRI",
          accountNumber: "1122334455667",
          accountHolder: overrides.groomFullName,
        },
        {
          bankOrWallet: "GOPAY",
          accountNumber: "089876543210",
          accountHolder: overrides.brideFullName,
        },
      ],
      shippingAddress: overrides.shippingAddress,
    },
    settings: {
      rsvpEnabled: true,
      showWishes: true,
    },
  });
}

export const TEMPLATE_REGISTRY: Record<TemplateId, TemplateDefinition> = {
  "the-wedding-times": {
    id: "the-wedding-times",
    name: "The Wedding Times",
    category: "editorial",
    description:
      "Desain koran klasik bergaya Vogue Special Edition dengan tipografi editorial elegan.",
    thumbnailUrl: "/templates/the-wedding-times/thumbnail.png",
    sortOrder: 1,
    defaultTheme: "classic",
    defaultMode: "light",
    dummyData: createBaseDummyData({
      title: "The Wedding Times | Chyntia & Rian — Special Edition",
      openingQuote:
        "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu cenderung dan merasa tenteram kepadanya. (QS. Ar-Rum: 21)",
      groomFullName: "Rian Nugraha, S.T.",
      groomNickName: "Rian",
      groomParents: "Putra dari Bp. Hendra Nugraha & Ibu Ratna Dewi",
      groomInstagram: "@rian.nugraha",
      brideFullName: "Pramarta Chyntia Andita, S.Ds.",
      brideNickName: "Chyntia",
      brideParents: "Putri dari Bp. Budi Santoso & Ibu Sari Lestari",
      brideInstagram: "@chyntia.andita",
      dateIso: "2027-08-15",
      venue1: "Masjid Istiqlal Jakarta",
      address1: "Jl. Taman Wijaya Kusuma, Pasar Baru, Jakarta Pusat",
      venue2: "The Dharmawangsa Jakarta",
      address2: "Jl. Brawijaya Raya No. 26, Kebayoran Baru, Jakarta Selatan",
      shippingAddress: "Jl. Kemang Timur No. 18, Jakarta Selatan 12730",
    }),
  },
  "airmail-to-forever": {
    id: "airmail-to-forever",
    name: "Airmail to Forever",
    category: "vintage",
    description:
      "Tema surat cinta pos udara vintage dengan perangko, tulisan tangan, dan nuansa romantis.",
    thumbnailUrl: "/templates/airmail-to-forever/thumbnail.png",
    sortOrder: 2,
    defaultTheme: "classic",
    defaultMode: "light",
    dummyData: createBaseDummyData({
      title: "Airmail to Forever | Nadia & Kevin",
      openingQuote:
        "Dua hati yang dipertemukan oleh waktu, dipersatukan oleh doa, dan dikirimkan dalam surat cinta menuju keabadian. (QS. Ar-Rum: 21)",
      groomFullName: "Kevin Pratama Wijaya",
      groomNickName: "Kevin",
      groomParents: "Putra dari Bp. Budi Wijaya & Ibu Sari Lestari",
      groomInstagram: "@kevinpratama",
      brideFullName: "Nadia Kusuma Putri",
      brideNickName: "Nadia",
      brideParents: "Putri dari Bp. Hendra Kusuma & Ibu Ratna Dewi",
      brideInstagram: "@nadiakusuma",
      dateIso: "2027-09-12",
      venue1: "Masjid Salman ITB",
      address1: "Jl. Ganesa No. 7, Coblong, Kota Bandung",
      venue2: "Gedung Sate Heritage Hall",
      address2: "Jl. Diponegoro No. 22, Citarum, Kota Bandung",
      shippingAddress: "Jl. Dago Pakar Barat No. 45, Bandung 40198",
    }),
  },
  "boarding-pass": {
    id: "boarding-pass",
    name: "Boarding Pass",
    category: "creative",
    description:
      "Undangan unik berbentuk tiket penerbangan menuju hari bahagia bersama pasangan.",
    thumbnailUrl: "/templates/boarding-pass/thumbnail.png",
    sortOrder: 3,
    defaultTheme: "classic",
    defaultMode: "light",
    dummyData: createBaseDummyData({
      title: "Boarding Pass to Forever | Alya & Dimas",
      openingQuote:
        "Perjalanan terindah adalah melangkah bersama menuju masa depan yang penuh keberkahan dan kasih sayang. (QS. Al-Furqan: 74)",
      groomFullName: "Dimas Aditya Ramadhan",
      groomNickName: "Dimas",
      groomParents: "Putra dari Bp. Agus Ramadhan & Ibu Maya Sari",
      groomInstagram: "@dimas.aditya",
      brideFullName: "Alya Putri Maharani",
      brideNickName: "Alya",
      brideParents: "Putri dari Bp. Surya Darmawan & Ibu Indah Permata",
      brideInstagram: "@alyamaharani",
      dateIso: "2027-10-10",
      venue1: "Masjid Agung Al-Azhar",
      address1: "Jl. Sisingamangaraja, Kebayoran Baru, Jakarta Selatan",
      venue2: "Glass House Ballroom",
      address2: "Jl. Jenderal Sudirman Kav. 52-53, Jakarta Selatan",
      shippingAddress: "Jl. Senopati No. 32, Kebayoran Baru, Jakarta Selatan",
    }),
  },
  "full-foto": {
    id: "full-foto",
    name: "The Lookbook",
    category: "editorial",
    description:
      "Gaya editorial majalah foto prewedding modern dengan bingkai potret elegan, tipografi kontemporer, dan dukungan 12 tema warna.",
    thumbnailUrl: "/templates/full-foto/thumbnail.png",
    sortOrder: 4,
    defaultTheme: "classic",
    defaultMode: "light",
    dummyData: createBaseDummyData({
      title: "The Lookbook | Hana & Fajar",
      openingQuote:
        "Dan segala sesuatu Kami ciptakan berpasang-pasangan supaya kamu mengingat kebesaran Allah. (QS. Adz-Dzariyat: 49)",
      groomFullName: "Fajar Pratama Putra",
      groomNickName: "Fajar",
      groomParents: "Putra dari Bp. Rahmat Hidayat & Ibu Lina Marlina",
      groomInstagram: "@fajarpratama",
      brideFullName: "Hana Salsabila",
      brideNickName: "Hana",
      brideParents: "Putri dari Bp. Gunawan Wibowo & Ibu Dewi Kartika",
      brideInstagram: "@hanasalsabila",
      dateIso: "2027-11-07",
      venue1: "Masjid Gedhe Kauman",
      address1: "Alun-Alun Keraton, Ngupasan, Kota Yogyakarta",
      venue2: "Pendopo Royal Ambarrukmo",
      address2: "Jl. Laksda Adisucipto No. 81, Sleman, Yogyakarta",
      shippingAddress: "Jl. Kaliurang KM 6.5 No. 12, Sleman, Yogyakarta",
    }),
  },
  instawedding: {
    id: "instawedding",
    name: "Instawedding",
    category: "modern",
    description:
      "Gaya feed media sosial interaktif yang akrab, modern, dan memikat tamu muda.",
    thumbnailUrl: "/templates/instawedding/thumbnail.png",
    sortOrder: 5,
    defaultTheme: "classic",
    defaultMode: "light",
    dummyData: createBaseDummyData({
      title: "Instawedding | Tiara & Bagas",
      openingQuote:
        "Mencintai bukan hanya saling menatap, tetapi bersama-sama memandang ke arah masa depan yang sama. (QS. Ar-Rum: 21)",
      groomFullName: "Bagas Mahendra",
      groomNickName: "Bagas",
      groomParents: "Putra dari Bp. Bambang Mahendra & Ibu Sri Wahyuni",
      groomInstagram: "@bagasmahendra",
      brideFullName: "Tiara Anindita",
      brideNickName: "Tiara",
      brideParents: "Putri dari Bp. Arifin Setiawan & Ibu Nia Kurniawati",
      brideInstagram: "@tiara.anindita",
      dateIso: "2027-11-21",
      venue1: "Masjid Nasional Al-Akbar",
      address1: "Jl. Masjid Al-Akbar Timur No. 1, Pagesangan, Surabaya",
      venue2: "Shangri-La Ballroom Surabaya",
      address2: "Jl. Mayjen Sungkono No. 120, Pakis, Surabaya",
      shippingAddress: "Jl. Darmo Permai Selatan No. 9, Surabaya 60226",
    }),
  },
  "scrapbook-v2": {
    id: "scrapbook-v2",
    name: "Scrapbook v2",
    category: "vintage",
    description:
      "Album kenangan scrapbook hangat dengan kolase foto polaroid dan catatan pribadi.",
    thumbnailUrl: "/templates/scrapbook-v2/thumbnail.png",
    sortOrder: 6,
    defaultTheme: "classic",
    defaultMode: "light",
    dummyData: createBaseDummyData({
      title: "Wedding Scrapbook | Clara & Reza",
      openingQuote:
        "Setiap lembar kenangan adalah doa, dan hari ini kami menulis bab terindah dalam buku kehidupan kami. (QS. Ar-Rum: 21)",
      groomFullName: "Reza Pahlevi, M.Ars.",
      groomNickName: "Reza",
      groomParents: "Putra dari Bp. Iskandar Muda & Ibu Yuniarti",
      groomInstagram: "@rezapahlevi",
      brideFullName: "Clara Aurelia, S.Psi.",
      brideNickName: "Clara",
      brideParents: "Putri dari Bp. Antonius Wijaya & Ibu Maria Margaretha",
      brideInstagram: "@clara.aurelia",
      dateIso: "2027-12-05",
      venue1: "Taman Kajoe Heritage",
      address1: "Jl. Cilandak Tengah No. 22, Jakarta Selatan",
      venue2: "Taman Kajoe Glass Pavilion",
      address2: "Jl. Cilandak Tengah No. 22, Jakarta Selatan",
      shippingAddress: "Jl. Cipete Raya No. 74, Cilandak, Jakarta Selatan",
    }),
  },
};

export const TEMPLATE_LIST: TemplateDefinition[] = TEMPLATE_IDS.map(
  (id) => TEMPLATE_REGISTRY[id],
);

export function isValidTemplateId(id: string): id is TemplateId {
  return (TEMPLATE_IDS as readonly string[]).includes(id);
}

export function getTemplateDefinition(id: string): TemplateDefinition | null {
  if (!isValidTemplateId(id)) {
    return null;
  }
  return TEMPLATE_REGISTRY[id];
}

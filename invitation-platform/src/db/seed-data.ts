export interface SeedPlan {
  id: string;
  name: string;
  priceIdr: number;
  originalPriceIdr: number | null;
  promoLabel: string | null;
  durationMonths: number;
  maxPhotos: number;
  allowCustomMusic: number;
  isActive: number;
}

export interface SeedTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  thumbnailUrl: string;
  isActive: number;
  sortOrder: number;
  createdAt: string;
}

export const SEED_PLANS: SeedPlan[] = [
  {
    id: "plan-6m",
    name: "Paket 6 Bulan",
    priceIdr: 99000,
    originalPriceIdr: null,
    promoLabel: null,
    durationMonths: 6,
    maxPhotos: 10,
    allowCustomMusic: 0,
    isActive: 1,
  },
  {
    id: "plan-12m",
    name: "Paket 12 Bulan",
    priceIdr: 149000,
    originalPriceIdr: null,
    promoLabel: null,
    durationMonths: 12,
    maxPhotos: 25,
    allowCustomMusic: 1,
    isActive: 1,
  },
];

export const SEED_TEMPLATES: SeedTemplate[] = [
  {
    id: "the-wedding-times",
    name: "The Wedding Times",
    category: "editorial",
    description:
      "Desain koran klasik edisi spesial dengan tipografi editorial elegan.",
    thumbnailUrl: "/templates/the-wedding-times/thumbnail.png",
    isActive: 1,
    sortOrder: 1,
    createdAt: "2026-12-09T00:00:00.000Z",
  },
  {
    id: "airmail-to-forever",
    name: "Airmail to Forever",
    category: "vintage",
    description:
      "Tema surat cinta pos udara vintage dengan perangko, tulisan tangan, dan nuansa romantis.",
    thumbnailUrl: "/templates/airmail-to-forever/thumbnail.png",
    isActive: 1,
    sortOrder: 2,
    createdAt: "2026-12-09T00:00:00.000Z",
  },
  {
    id: "boarding-pass",
    name: "Boarding Pass",
    category: "creative",
    description:
      "Undangan unik berbentuk tiket penerbangan menuju hari bahagia bersama pasangan.",
    thumbnailUrl: "/templates/boarding-pass/thumbnail.png",
    isActive: 1,
    sortOrder: 3,
    createdAt: "2026-12-09T00:00:00.000Z",
  },
  {
    id: "full-foto",
    name: "The Lookbook",
    category: "editorial",
    description:
      "Gaya editorial majalah foto prewedding modern dengan bingkai potret elegan, tipografi kontemporer, dan dukungan 12 tema warna.",
    thumbnailUrl: "/templates/full-foto/thumbnail.png",
    isActive: 1,
    sortOrder: 4,
    createdAt: "2026-12-09T00:00:00.000Z",
  },
  {
    id: "instawedding",
    name: "Instawedding",
    category: "modern",
    description:
      "Gaya feed media sosial interaktif yang akrab, modern, dan memikat tamu muda.",
    thumbnailUrl: "/templates/instawedding/thumbnail.png",
    isActive: 1,
    sortOrder: 5,
    createdAt: "2026-12-09T00:00:00.000Z",
  },
  {
    id: "scrapbook-v2",
    name: "Scrapbook v2",
    category: "vintage",
    description:
      "Album kenangan scrapbook hangat dengan kolase foto polaroid dan catatan pribadi.",
    thumbnailUrl: "/templates/scrapbook-v2/thumbnail.png",
    isActive: 1,
    sortOrder: 6,
    createdAt: "2026-12-09T00:00:00.000Z",
  },
];

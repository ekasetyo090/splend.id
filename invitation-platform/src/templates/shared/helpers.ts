import {
  THEME_PRESET_IDS,
  type EventItemData,
  type InvitationData,
  type ThemePresetId,
} from "@/core/schemas/invitation";
import { TEMPLATE_REGISTRY, type TemplateId } from "../registry";

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const MONTH_ABBR_EN = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

const DAY_NAMES_ID = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

const BANK_LOGO_MAP: Record<string, string> = {
  BCA: "bca.svg",
  MANDIRI: "mandiri.svg",
  "BANK MANDIRI": "mandiri.svg",
  BRI: "bri.svg",
  BNI: "bni.svg",
  BSI: "bsi.svg",
  GOPAY: "gopay.svg",
  OVO: "ovo.svg",
  DANA: "dana.svg",
  SHOPEEPAY: "shopeepay.svg",
  CIMB: "cimb.svg",
  "CIMB NIAGA": "cimb.svg",
  DANAMON: "danamon.svg",
  OCBC: "ocbc.svg",
  "OCBC NISP": "ocbc.svg",
  PERMATA: "permata.svg",
  "PERMATA BANK": "permata.svg",
  QRIS: "qris.svg",
};

export function resolveThemeConfig(
  templateId: TemplateId,
  data: InvitationData,
): {
  themePreset: ThemePresetId;
  themeMode: "light" | "dark";
} {
  const reg = TEMPLATE_REGISTRY[templateId];
  const fallbackTheme: ThemePresetId = (
    THEME_PRESET_IDS as readonly string[]
  ).includes(reg.defaultTheme)
    ? (reg.defaultTheme as ThemePresetId)
    : "classic";
  const themePreset = data.settings.themePreset ?? fallbackTheme;
  const themeMode = data.settings.themeMode ?? reg.defaultMode;

  return {
    themePreset,
    themeMode,
  };
}

export function sanitizeDisplayUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
        parsed.pathname.startsWith("/api/media/")
      ) {
        return parsed.pathname;
      }
    } catch {
      return null;
    }
    return trimmed;
  }
  if (trimmed.startsWith("/templates/") || trimmed.startsWith("/api/media/")) {
    return trimmed;
  }
  return null;
}

export function sanitizeExternalHttpsUrl(
  url: string | undefined,
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return trimmed.startsWith("https://") ? trimmed : null;
}

export type SocialPlatform =
  | "instagram"
  | "threads"
  | "twitter"
  | "tiktok"
  | "facebook";

const SOCIAL_BASE_URLS: Record<SocialPlatform, string> = {
  instagram: "https://instagram.com/",
  threads: "https://www.threads.net/@",
  twitter: "https://x.com/",
  tiktok: "https://www.tiktok.com/@",
  facebook: "https://www.facebook.com/",
};

export function buildSocialUrl(
  platform: SocialPlatform,
  handleOrUrl: string | undefined,
): string | null {
  if (!handleOrUrl) return null;
  const trimmed = handleOrUrl.trim();
  if (!trimmed || trimmed.startsWith("//")) return null;

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    if (!trimmed.toLowerCase().startsWith("https://")) {
      return null;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" || !parsed.hostname) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  const handle = trimmed.replace(/^@+/, "").trim();
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(handle)) {
    return null;
  }
  return `${SOCIAL_BASE_URLS[platform]}${handle}`;
}

export function buildInstagramUrl(handleOrUrl: string | undefined): string | null {
  return buildSocialUrl("instagram", handleOrUrl);
}

export function getDisplayGuestName(guestName?: string): string {
  const cleaned = (guestName ?? "").trim();
  return cleaned || "Tamu Undangan";
}

export function getCouplePairName(data: InvitationData): string {
  return `${data.couple.bride.nickName} & ${data.couple.groom.nickName}`;
}

export function getCoupleHandle(data: InvitationData): string {
  const bride = data.couple.bride.nickName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const groom = data.couple.groom.nickName.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${bride || "bride"}.${groom || "groom"}`;
}

function parseIsoDateParts(dateIso: string): {
  year: number;
  monthIndex: number;
  day: number;
} | null {
  const match = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null;
  return { year, monthIndex, day };
}

export function formatDateIndoLong(dateIso: string): string {
  const parts = parseIsoDateParts(dateIso);
  if (!parts) return dateIso;
  return `${parts.day} ${MONTH_NAMES_ID[parts.monthIndex]} ${parts.year}`;
}

export function formatDateIndoFull(dateIso: string): string {
  const parts = parseIsoDateParts(dateIso);
  if (!parts) return dateIso;
  const utcDate = new Date(Date.UTC(parts.year, parts.monthIndex, parts.day));
  const dayName = DAY_NAMES_ID[utcDate.getUTCDay()] ?? "";
  return `${dayName}, ${parts.day} ${MONTH_NAMES_ID[parts.monthIndex]} ${parts.year}`;
}

export function formatDateCompact(dateIso: string): string {
  const parts = parseIsoDateParts(dateIso);
  if (!parts) return dateIso;
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.monthIndex + 1).padStart(2, "0");
  return `${dd}.${mm}.${parts.year}`;
}

export function formatDateShort(dateIso: string): string {
  const parts = parseIsoDateParts(dateIso);
  if (!parts) return dateIso;
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.monthIndex + 1).padStart(2, "0");
  const yy = String(parts.year).slice(-2);
  return `${dd}.${mm}.${yy}`;
}

export function formatDayMonth(dateIso: string): {
  dayMonth: string;
  year: string;
} {
  const parts = parseIsoDateParts(dateIso);
  if (!parts) return { dayMonth: "01.01", year: "2027" };
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.monthIndex + 1).padStart(2, "0");
  return { dayMonth: `${dd}.${mm}`, year: String(parts.year) };
}

export function formatBoardingDate(dateIso: string): string {
  const parts = parseIsoDateParts(dateIso);
  if (!parts) return dateIso;
  const dd = String(parts.day).padStart(2, "0");
  const mon = MONTH_ABBR_EN[parts.monthIndex] ?? "DEC";
  return `${dd} ${mon} ${parts.year}`;
}

export function extractStartHourMinute(startTime: string): string {
  const match = startTime.match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return "08:00";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

export function getCountdownTargetIso(event: EventItemData | undefined): string {
  if (!event) return "2027-08-15T08:00:00+07:00";
  const hm = extractStartHourMinute(event.startTime);
  const upper = event.startTime.toUpperCase();
  const offset = upper.includes("WITA")
    ? "+08:00"
    : upper.includes("WIT") && !upper.includes("WIB")
      ? "+09:00"
      : "+07:00";
  return `${event.dateIso}T${hm}:00${offset}`;
}

export function getBankLogoUrl(
  templateId: TemplateId,
  bankOrWallet: string,
): string | null {
  const key = bankOrWallet.trim().toUpperCase();
  const file = BANK_LOGO_MAP[key];
  if (!file) return null;
  return `/templates/${templateId}/svg-bank/${file}`;
}

export function resolveTemplateMedia(
  templateId: TemplateId,
  data: InvitationData,
) {
  const defaultCover = `/templates/${templateId}/asset/cover.webp`;
  const coverImage = sanitizeDisplayUrl(data.meta.coverImageUrl) ?? defaultCover;

  const customGallery = data.gallery
    .map((u) => sanitizeDisplayUrl(u))
    .filter((u): u is string => u !== null);

  const defaultGallery = [1, 2, 3, 4, 5, 6, 7].map(
    (n) => `/templates/${templateId}/asset/galeri-${n}.webp`,
  );

  const galleryImages =
    customGallery.length > 0 ? customGallery : defaultGallery;

  const profileAvatar =
    sanitizeDisplayUrl(data.meta.coverImageUrl) ??
    customGallery[0] ??
    `/templates/${templateId}/asset/galeri-2.webp`;

  const bridePhoto =
    sanitizeDisplayUrl(data.couple.bride.photoUrl) ??
    `/templates/${templateId}/asset/wanita.webp`;

  const groomPhoto =
    sanitizeDisplayUrl(data.couple.groom.photoUrl) ??
    `/templates/${templateId}/asset/pria.webp`;

  const storyPhotos = data.stories.map(
    (s, idx) =>
      sanitizeDisplayUrl(s.photoUrl) ??
      `/templates/${templateId}/asset/story-${(idx % 3) + 1}.webp`,
  );

  const navThumbs = [
    sanitizeDisplayUrl(data.meta.navThumbs?.saveDate) ??
      galleryImages[0] ??
      defaultCover,
    sanitizeDisplayUrl(data.meta.navThumbs?.couple) ?? bridePhoto,
    sanitizeDisplayUrl(data.meta.navThumbs?.story) ??
      storyPhotos[0] ??
      `/templates/${templateId}/asset/story-1.webp`,
    sanitizeDisplayUrl(data.meta.navThumbs?.events) ??
      galleryImages[3] ??
      `/templates/${templateId}/asset/galeri-4.webp`,
    sanitizeDisplayUrl(data.meta.navThumbs?.gallery) ??
      galleryImages[4] ??
      `/templates/${templateId}/asset/galeri-5.webp`,
    sanitizeDisplayUrl(data.meta.navThumbs?.rsvp) ?? groomPhoto,
  ];

  const coverSlides = [coverImage, ...storyPhotos.slice(0, 3)].filter(Boolean);

  return {
    coverImage,
    profileAvatar,
    bridePhoto,
    groomPhoto,
    storyPhotos,
    galleryImages,
    navThumbs,
    coverSlides,
  };
}

export function buildPassportMrz(
  fullName: string,
  gender: "F" | "M",
  dateIso: string,
  brideNick: string,
  groomNick: string,
): [string, string] {
  const cleanName = fullName
    .toUpperCase()
    .replace(/[^A-Z\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .join("<<");

  const line1 = `P<IDN<<${cleanName}`.padEnd(44, "<").slice(0, 44);
  const parts = parseIsoDateParts(dateIso) ?? {
    year: 2027,
    monthIndex: 7,
    day: 15,
  };
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.monthIndex + 1).padStart(2, "0");
  const yy = String(parts.year).slice(-2);
  const bInit = (brideNick.trim().charAt(0) || "A").toUpperCase();
  const gInit = (groomNick.trim().charAt(0) || "B").toUpperCase();
  const docCode = `${bInit}${gInit}${dd}${mm}${yy}`;
  const birthCode = gender === "F" ? "9901012" : "9805051";
  const expCode = `${yy}${mm}${dd}6`;
  const endDigits = gender === "F" ? "04" : "08";
  const line2 =
    `${docCode}<${gender === "F" ? "8" : "9"}IDN${birthCode}${gender}${expCode}`
      .padEnd(42, "<")
      .slice(0, 42) + endDigits;

  return [line1, line2];
}

export function buildOpenGraphMeta(
  data: InvitationData,
  templateId: TemplateId,
  originUrl: string,
) {
  const primaryEvent = data.events[0];
  const eventDateText = primaryEvent
    ? formatDateIndoLong(primaryEvent.dateIso)
    : "";
  const pairName = getCouplePairName(data);
  const description = eventDateText
    ? `Kepada Yth. Bapak/Ibu/Saudara/i, kami mengundang Anda untuk menghadiri pernikahan ${pairName} pada ${eventDateText}.`
    : `Kepada Yth. Bapak/Ibu/Saudara/i, kami mengundang Anda untuk menghadiri pernikahan ${pairName}.`;

  const imageUrl =
    sanitizeExternalHttpsUrl(data.meta.coverImageUrl) ??
    new URL(`/templates/${templateId}/asset/cover.webp`, originUrl).toString();

  return {
    title: data.meta.title,
    description,
    imageUrl,
  };
}

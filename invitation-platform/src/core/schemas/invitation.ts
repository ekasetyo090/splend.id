import { z } from "zod";

const httpsUrl = z
  .url()
  .refine((u) => u.startsWith("https://"), "URL harus menggunakan protokol https://");

export const THEME_PRESET_IDS = [
  "classic",
  "oat-pearl",
  "matcha-linen",
  "blue-aura",
  "persimmon-clay",
  "jade-mineral",
  "velvet-plum",
  "mocha-suede",
  "lilac-haze",
  "ballet-blush",
  "chrome-slate",
  "honey-amber",
] as const;

export type ThemePresetId = (typeof THEME_PRESET_IDS)[number];
export const ThemePresetSchema = z.enum(THEME_PRESET_IDS);
export const ThemeModeSchema = z.enum(["light", "dark"]);

export const PersonSchema = z.object({
  fullName: z.string().min(1).max(120),
  nickName: z.string().min(1).max(40),
  parentsInfo: z.string().max(200).default(""),
  instagram: z.string().max(120).optional(),
  threads: z.string().max(120).optional(),
  twitter: z.string().max(120).optional(),
  tiktok: z.string().max(120).optional(),
  facebook: z.string().max(120).optional(),
  photoUrl: httpsUrl.optional(),
});

export const EventItemSchema = z.object({
  title: z.string().min(1).max(80),
  dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().min(1).max(20),
  endTime: z.string().max(20).optional(),
  venueName: z.string().min(1).max(120),
  address: z.string().min(1).max(300),
  mapsUrl: httpsUrl.optional(),
});

export const StoryItemSchema = z.object({
  year: z.string().min(1).max(20),
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  photoUrl: httpsUrl.optional(),
});

export const GiftAccountSchema = z.object({
  bankOrWallet: z.string().min(1).max(60),
  accountNumber: z.string().min(1).max(50),
  accountHolder: z.string().min(1).max(100),
});

export const NavThumbsSchema = z.object({
  saveDate: httpsUrl.optional(),
  couple: httpsUrl.optional(),
  story: httpsUrl.optional(),
  events: httpsUrl.optional(),
  gallery: httpsUrl.optional(),
  rsvp: httpsUrl.optional(),
});

export const InvitationDataSchema = z.object({
  meta: z.object({
    title: z.string().min(1).max(120),
    openingQuote: z.string().max(400).default(""),
    coverImageUrl: httpsUrl.optional(),
    musicUrl: httpsUrl.optional(),
    navThumbs: NavThumbsSchema.optional(),
  }),
  couple: z.object({
    groom: PersonSchema,
    bride: PersonSchema,
  }),
  events: z.array(EventItemSchema).min(1).max(5),
  gallery: z.array(httpsUrl).max(25).default([]),
  stories: z.array(StoryItemSchema).max(10).default([]),
  gifts: z.object({
    enabled: z.boolean().default(true),
    accounts: z.array(GiftAccountSchema).max(5).default([]),
    shippingAddress: z.string().max(300).optional(),
    qrisImageUrl: httpsUrl.optional(),
    qrisCaption: z.string().max(120).optional(),
  }),
  settings: z.object({
    themePreset: ThemePresetSchema.optional(),
    themeMode: ThemeModeSchema.optional(),
    rsvpEnabled: z.boolean().default(true),
    showWishes: z.boolean().default(true),
    whatsappMessageTemplate: z
      .string()
      .max(1000)
      .default(
        "Kepada Yth. {guestName},\n\nTanpa mengurangi rasa hormat, kami mengundang Anda untuk menghadiri acara pernikahan kami:\n{link}",
      ),
  }),
});

export type PersonData = z.infer<typeof PersonSchema>;
export type EventItemData = z.infer<typeof EventItemSchema>;
export type StoryItemData = z.infer<typeof StoryItemSchema>;
export type GiftAccountData = z.infer<typeof GiftAccountSchema>;
export type NavThumbsData = z.infer<typeof NavThumbsSchema>;
export type InvitationData = z.infer<typeof InvitationDataSchema>;

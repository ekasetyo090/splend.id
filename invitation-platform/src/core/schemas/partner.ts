import { z } from "zod";

export function isValidHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const PartnerNameSchema = z.union([
  z
    .string()
    .trim()
    .transform((v) => (v.length === 0 ? null : v))
    .pipe(
      z.union([
        z
          .string()
          .min(2, "Nama brand mitra minimal 2 karakter.")
          .max(80, "Nama brand mitra maksimal 80 karakter."),
        z.null(),
      ]),
    ),
  z.null(),
]);

export const PartnerUrlSchema = z.union([
  z
    .string()
    .trim()
    .transform((v) => (v.length === 0 ? null : v))
    .pipe(
      z.union([
        z
          .string()
          .max(200, "Link mitra maksimal 200 karakter.")
          .refine(
            isValidHttpsUrl,
            "Link mitra wajib URL https:// yang valid.",
          ),
        z.null(),
      ]),
    ),
  z.null(),
]);

export const PartnerBrandingInputSchema = z.object({
  partnerName: PartnerNameSchema,
  partnerUrl: PartnerUrlSchema.optional().default(null),
});

export type PartnerBrandingInput = z.infer<typeof PartnerBrandingInputSchema>;

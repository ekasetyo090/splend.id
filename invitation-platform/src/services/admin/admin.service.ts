import { and, asc, desc, eq, isNotNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { addMonthsUtc } from "@/core/pricing/lifecycle";
import { resolveMostPopularPlanId } from "@/core/pricing/plans";
import { PromoCodeFormatSchema } from "@/core/pricing/promo";
import { PartnerNameSchema, PartnerUrlSchema } from "@/core/schemas/partner";
import { validateSlug } from "@/core/security/slug";
import type { Database } from "@/db/client";
import {
  creditBundles,
  creditOrders,
  creditTransactions,
  invitations,
  orders,
  plans,
  promoCodes,
  templates,
  users,
} from "@/db/schema";
import type { AuthUser, ServiceResult } from "@/services/auth/service";

const booleanOrBitSchema = z
  .union([z.boolean(), z.literal(0), z.literal(1)])
  .transform((val) => Boolean(val));

export const CreateAdminPlanInputSchema = z.object({
  id: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .pipe(
      z
        .string()
        .regex(
          /^[a-z0-9-]{3,40}$/,
          "ID paket wajib 3–40 karakter huruf kecil (a-z), angka (0-9), atau tanda hubung (-).",
        ),
    ),
  name: z
    .string()
    .trim()
    .min(2, "Nama paket minimal 2 karakter.")
    .max(80, "Nama paket maksimal 80 karakter."),
  priceIdr: z
    .number({ error: "Harga paket harus berupa angka bulat." })
    .int("Harga paket harus berupa bilangan bulat IDR.")
    .min(10_000, "Harga paket minimal Rp 10.000.")
    .max(100_000_000, "Harga paket maksimal Rp 100.000.000."),
  originalPriceIdr: z
    .union([
      z
        .number({ error: "Harga coret harus berupa angka bulat." })
        .int("Harga coret harus berupa bilangan bulat IDR.")
        .min(10_000, "Harga coret minimal Rp 10.000.")
        .max(100_000_000, "Harga coret maksimal Rp 100.000.000."),
      z.null(),
    ])
    .optional()
    .default(null),
  promoLabel: z
    .union([
      z
        .string()
        .trim()
        .max(40, "Label promo maksimal 40 karakter.")
        .transform((val) => (val.length === 0 ? null : val)),
      z.null(),
    ])
    .optional()
    .default(null),
  durationMonths: z
    .number({ error: "Durasi harus berupa angka bulat." })
    .int("Durasi harus berupa bilangan bulat.")
    .min(1, "Durasi minimal 1 bulan.")
    .max(60, "Durasi maksimal 60 bulan."),
  maxPhotos: z
    .number({ error: "Kuota foto harus berupa angka bulat." })
    .int("Kuota foto harus berupa bilangan bulat.")
    .min(1, "Kuota foto minimal 1.")
    .max(25, "Kuota foto maksimal 25."),
  allowCustomMusic: booleanOrBitSchema.default(false),
  creditCost: z
    .union([
      z
        .number({ error: "Biaya kredit harus berupa angka bulat." })
        .int("Biaya kredit harus berupa bilangan bulat.")
        .min(1, "Biaya kredit minimal 1.")
        .max(1000, "Biaya kredit maksimal 1000."),
      z.null(),
    ])
    .optional()
    .default(null),
  isActive: booleanOrBitSchema.default(true),
});

export const UpdateAdminPlanInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Nama paket minimal 2 karakter.")
      .max(80, "Nama paket maksimal 80 karakter.")
      .optional(),
    priceIdr: z
      .number({ error: "Harga paket harus berupa angka bulat." })
      .int("Harga paket harus berupa bilangan bulat IDR.")
      .min(10_000, "Harga paket minimal Rp 10.000.")
      .max(100_000_000, "Harga paket maksimal Rp 100.000.000.")
      .optional(),
    originalPriceIdr: z
      .union([
        z
          .number({ error: "Harga coret harus berupa angka bulat." })
          .int("Harga coret harus berupa bilangan bulat IDR.")
          .min(10_000, "Harga coret minimal Rp 10.000.")
          .max(100_000_000, "Harga coret maksimal Rp 100.000.000."),
        z.null(),
      ])
      .optional(),
    promoLabel: z
      .union([
        z
          .string()
          .trim()
          .max(40, "Label promo maksimal 40 karakter.")
          .transform((val) => (val.length === 0 ? null : val)),
        z.null(),
      ])
      .optional(),
    durationMonths: z
      .number({ error: "Durasi harus berupa angka bulat." })
      .int("Durasi harus berupa bilangan bulat.")
      .min(1, "Durasi minimal 1 bulan.")
      .max(60, "Durasi maksimal 60 bulan.")
      .optional(),
    maxPhotos: z
      .number({ error: "Kuota foto harus berupa angka bulat." })
      .int("Kuota foto harus berupa bilangan bulat.")
      .min(1, "Kuota foto minimal 1.")
      .max(25, "Kuota foto maksimal 25.")
      .optional(),
    allowCustomMusic: booleanOrBitSchema.optional(),
    creditCost: z
      .union([
        z
          .number({ error: "Biaya kredit harus berupa angka bulat." })
          .int("Biaya kredit harus berupa bilangan bulat.")
          .min(1, "Biaya kredit minimal 1.")
          .max(1000, "Biaya kredit maksimal 1000."),
        z.null(),
      ])
      .optional(),
    isActive: booleanOrBitSchema.optional(),
  })
  .refine(
    (val) =>
      val.name !== undefined ||
      val.priceIdr !== undefined ||
      val.originalPriceIdr !== undefined ||
      val.promoLabel !== undefined ||
      val.durationMonths !== undefined ||
      val.maxPhotos !== undefined ||
      val.allowCustomMusic !== undefined ||
      val.creditCost !== undefined ||
      val.isActive !== undefined,
    { message: "Minimal satu field paket harus diperbarui." },
  );

export const UpdateAdminTemplateInputSchema = z
  .object({
    isActive: booleanOrBitSchema.optional(),
    sortOrder: z
      .number({ error: "Urutan tampil harus berupa angka bulat." })
      .int("Urutan tampil harus berupa bilangan bulat.")
      .min(0, "Urutan tampil minimal 0.")
      .max(9999, "Urutan tampil maksimal 9999.")
      .optional(),
  })
  .refine((val) => val.isActive !== undefined || val.sortOrder !== undefined, {
    message: "Minimal isActive atau sortOrder harus diperbarui.",
  });

export const AdminOverrideInvitationInputSchema = z
  .object({
    slug: z.string().trim().min(1, "Slug tidak boleh kosong.").optional(),
    status: z.enum(["draft", "published", "expired", "archived"]).optional(),
    expiresAt: z.union([z.string().trim().min(1), z.null()]).optional(),
    extendMonths: z
      .number({ error: "Perpanjangan bulan harus berupa angka bulat." })
      .int("Perpanjangan bulan harus berupa bilangan bulat.")
      .min(1, "Perpanjangan minimal 1 bulan.")
      .max(36, "Perpanjangan maksimal 36 bulan.")
      .optional(),
  })
  .refine(
    (val) =>
      val.slug !== undefined ||
      val.status !== undefined ||
      val.expiresAt !== undefined ||
      val.extendMonths !== undefined,
    { message: "Minimal satu perubahan override harus diisi." },
  );

export const AdminOrdersFilterSchema = z.object({
  status: z.enum(["pending", "paid", "expired", "failed"]).optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export const UpdateAdminUserPartnerInputSchema = z
  .object({
    partnerName: PartnerNameSchema.optional(),
    partnerUrl: PartnerUrlSchema.optional(),
    canSelfCobrand: booleanOrBitSchema.optional(),
  })
  .refine(
    (val) =>
      val.partnerName !== undefined || val.canSelfCobrand !== undefined,
    { message: "Minimal pengaturan brand mitra atau akses self-service harus diisi." },
  );

export const CreateAdminPromoInputSchema = z.object({
  code: PromoCodeFormatSchema,
  description: z
    .string()
    .trim()
    .max(160, "Deskripsi voucher maksimal 160 karakter.")
    .default(""),
  discountType: z.enum(["percent", "fixed"]),
  discountValue: z
    .number({ error: "Nilai diskon harus berupa angka bulat." })
    .int("Nilai diskon harus berupa bilangan bulat.")
    .min(1, "Nilai diskon minimal 1."),
  maxDiscountIdr: z
    .union([
      z
        .number({ error: "Maksimal diskon harus berupa angka bulat." })
        .int("Maksimal diskon harus berupa bilangan bulat IDR.")
        .min(1000, "Maksimal diskon minimal Rp 1.000.")
        .max(100_000_000, "Maksimal diskon terlalu besar."),
      z.null(),
    ])
    .optional()
    .default(null),
  minOrderIdr: z
    .number({ error: "Minimal order harus berupa angka bulat." })
    .int("Minimal order harus berupa bilangan bulat IDR.")
    .min(0, "Minimal order tidak boleh negatif.")
    .max(100_000_000, "Minimal order terlalu besar.")
    .default(0),
  maxUses: z
    .union([
      z
        .number({ error: "Kuota maksimal harus berupa angka bulat." })
        .int("Kuota maksimal harus berupa bilangan bulat.")
        .min(1, "Kuota maksimal minimal 1.")
        .max(1_000_000, "Kuota maksimal terlalu besar."),
      z.null(),
    ])
    .optional()
    .default(null),
  startsAt: z
    .union([
      z
        .string()
        .trim()
        .transform((v) => (v.length === 0 ? null : v)),
      z.null(),
    ])
    .optional()
    .default(null),
  expiresAt: z
    .union([
      z
        .string()
        .trim()
        .transform((v) => (v.length === 0 ? null : v)),
      z.null(),
    ])
    .optional()
    .default(null),
  isActive: booleanOrBitSchema.default(true),
});

export const UpdateAdminPromoInputSchema = z
  .object({
    code: PromoCodeFormatSchema.optional(),
    description: z
      .string()
      .trim()
      .max(160, "Deskripsi voucher maksimal 160 karakter.")
      .optional(),
    discountType: z.enum(["percent", "fixed"]).optional(),
    discountValue: z
      .number({ error: "Nilai diskon harus berupa angka bulat." })
      .int("Nilai diskon harus berupa bilangan bulat.")
      .min(1, "Nilai diskon minimal 1.")
      .optional(),
    maxDiscountIdr: z
      .union([
        z
          .number({ error: "Maksimal diskon harus berupa angka bulat." })
          .int("Maksimal diskon harus berupa bilangan bulat IDR.")
          .min(1000, "Maksimal diskon minimal Rp 1.000.")
          .max(100_000_000, "Maksimal diskon terlalu besar."),
        z.null(),
      ])
      .optional(),
    minOrderIdr: z
      .number({ error: "Minimal order harus berupa angka bulat." })
      .int("Minimal order harus berupa bilangan bulat IDR.")
      .min(0, "Minimal order tidak boleh negatif.")
      .max(100_000_000, "Minimal order terlalu besar.")
      .optional(),
    maxUses: z
      .union([
        z
          .number({ error: "Kuota maksimal harus berupa angka bulat." })
          .int("Kuota maksimal harus berupa bilangan bulat.")
          .min(1, "Kuota maksimal minimal 1.")
          .max(1_000_000, "Kuota maksimal terlalu besar."),
        z.null(),
      ])
      .optional(),
    startsAt: z
      .union([
        z
          .string()
          .trim()
          .transform((v) => (v.length === 0 ? null : v)),
        z.null(),
      ])
      .optional(),
    expiresAt: z
      .union([
        z
          .string()
          .trim()
          .transform((v) => (v.length === 0 ? null : v)),
        z.null(),
      ])
      .optional(),
    isActive: booleanOrBitSchema.optional(),
  })
  .refine(
    (val) =>
      val.code !== undefined ||
      val.description !== undefined ||
      val.discountType !== undefined ||
      val.discountValue !== undefined ||
      val.maxDiscountIdr !== undefined ||
      val.minOrderIdr !== undefined ||
      val.maxUses !== undefined ||
      val.startsAt !== undefined ||
      val.expiresAt !== undefined ||
      val.isActive !== undefined,
    { message: "Minimal satu field voucher harus diperbarui." },
  );

export interface AdminOverviewDto {
  totalUsers: number;
  invitations: {
    total: number;
    draft: number;
    published: number;
    expired: number;
    archived: number;
  };
  orders: {
    total: number;
    pending: number;
    paid: number;
    expired: number;
    failed: number;
  };
  totalPaidOrders: number;
  totalRevenueIdr: number;
}

export interface AdminPlanDto {
  id: string;
  name: string;
  priceIdr: number;
  originalPriceIdr: number | null;
  promoLabel: string | null;
  durationMonths: number;
  maxPhotos: number;
  allowCustomMusic: boolean;
  creditCost: number | null;
  isActive: boolean;
  paidOrderCount: number;
  isMostPopular: boolean;
}

export interface AdminPromoDto {
  id: string;
  code: string;
  description: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  maxDiscountIdr: number | null;
  minOrderIdr: number;
  maxUses: number | null;
  usedCount: number;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTemplateDto {
  id: string;
  name: string;
  category: string;
  description: string;
  thumbnailUrl: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface AdminInvitationDto {
  id: string;
  slug: string;
  status: "draft" | "published" | "expired" | "archived";
  templateId: string;
  templateName: string | null;
  planId: string | null;
  planName: string | null;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  coupleTitle: string;
  publishedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrderDto {
  id: string;
  orderCode: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  invitationId: string;
  invitationSlug: string;
  planId: string;
  planName: string;
  orderType: "activation" | "renewal";
  amountIdr: number;
  creditsUsed: number;
  promoCode: string | null;
  discountIdr: number;
  paymentGateway: string;
  paymentMethod: string;
  status: "pending" | "paid" | "expired" | "failed";
  gatewayRef: string | null;
  checkoutUrl: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserDto {
  id: string;
  email: string;
  name: string;
  role: "client" | "admin";
  partnerName: string | null;
  partnerUrl: string | null;
  canSelfCobrand: boolean;
  creditBalance: number;
  invitationCount: number;
  createdAt: string;
}

export interface AdminCreditBundleDto {
  id: string;
  name: string;
  description: string;
  credits: number;
  priceIdr: number;
  originalPriceIdr: number | null;
  promoLabel: string | null;
  isActive: boolean;
  paidOrderCount: number;
  createdAt: string;
  updatedAt: string;
}

export const CreateAdminCreditBundleInputSchema = z.object({
  id: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .pipe(
      z
        .string()
        .regex(
          /^[a-z0-9-]{3,40}$/,
          "ID bundle wajib 3–40 karakter huruf kecil (a-z), angka (0-9), atau tanda hubung (-).",
        ),
    ),
  name: z
    .string()
    .trim()
    .min(2, "Nama bundle minimal 2 karakter.")
    .max(80, "Nama bundle maksimal 80 karakter."),
  description: z
    .string()
    .trim()
    .max(200, "Deskripsi bundle maksimal 200 karakter.")
    .default(""),
  credits: z
    .number({ error: "Jumlah kredit harus berupa angka bulat." })
    .int("Jumlah kredit harus berupa bilangan bulat.")
    .min(1, "Jumlah kredit minimal 1.")
    .max(1000, "Jumlah kredit maksimal 1.000."),
  priceIdr: z
    .number({ error: "Harga bundle harus berupa angka bulat." })
    .int("Harga bundle harus berupa bilangan bulat IDR.")
    .min(10_000, "Harga bundle minimal Rp 10.000.")
    .max(100_000_000, "Harga bundle maksimal Rp 100.000.000."),
  originalPriceIdr: z
    .union([
      z
        .number({ error: "Harga coret harus berupa angka bulat." })
        .int("Harga coret harus berupa bilangan bulat IDR.")
        .min(10_000, "Harga coret minimal Rp 10.000.")
        .max(100_000_000, "Harga coret maksimal Rp 100.000.000."),
      z.null(),
    ])
    .optional()
    .default(null),
  promoLabel: z
    .union([
      z
        .string()
        .trim()
        .max(40, "Label promo maksimal 40 karakter.")
        .transform((val) => (val.length === 0 ? null : val)),
      z.null(),
    ])
    .optional()
    .default(null),
  isActive: booleanOrBitSchema.default(true),
});

export const UpdateAdminCreditBundleInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Nama bundle minimal 2 karakter.")
      .max(80, "Nama bundle maksimal 80 karakter.")
      .optional(),
    description: z
      .string()
      .trim()
      .max(200, "Deskripsi bundle maksimal 200 karakter.")
      .optional(),
    credits: z
      .number({ error: "Jumlah kredit harus berupa angka bulat." })
      .int("Jumlah kredit harus berupa bilangan bulat.")
      .min(1, "Jumlah kredit minimal 1.")
      .max(1000, "Jumlah kredit maksimal 1.000.")
      .optional(),
    priceIdr: z
      .number({ error: "Harga bundle harus berupa angka bulat." })
      .int("Harga bundle harus berupa bilangan bulat IDR.")
      .min(10_000, "Harga bundle minimal Rp 10.000.")
      .max(100_000_000, "Harga bundle maksimal Rp 100.000.000.")
      .optional(),
    originalPriceIdr: z
      .union([
        z
          .number({ error: "Harga coret harus berupa angka bulat." })
          .int("Harga coret harus berupa bilangan bulat IDR.")
          .min(10_000, "Harga coret minimal Rp 10.000.")
          .max(100_000_000, "Harga coret maksimal Rp 100.000.000."),
        z.null(),
      ])
      .optional(),
    promoLabel: z
      .union([
        z
          .string()
          .trim()
          .max(40, "Label promo maksimal 40 karakter.")
          .transform((val) => (val.length === 0 ? null : val)),
        z.null(),
      ])
      .optional(),
    isActive: booleanOrBitSchema.optional(),
  })
  .refine(
    (val) =>
      val.name !== undefined ||
      val.description !== undefined ||
      val.credits !== undefined ||
      val.priceIdr !== undefined ||
      val.originalPriceIdr !== undefined ||
      val.promoLabel !== undefined ||
      val.isActive !== undefined,
    { message: "Minimal satu field bundle kredit harus diperbarui." },
  );

export const AdjustAdminUserCreditsInputSchema = z.object({
  delta: z
    .number({ error: "Perubahan kredit (delta) harus berupa angka bulat." })
    .int("Perubahan kredit harus berupa bilangan bulat.")
    .refine((v) => v !== 0 && Math.abs(v) <= 10_000, {
      message: "Delta kredit tidak boleh 0 dan maksimal ±10.000.",
    }),
  note: z
    .string()
    .trim()
    .min(3, "Catatan penyesuaian minimal 3 karakter.")
    .max(200, "Catatan penyesuaian maksimal 200 karakter."),
});

function escapeSqlLike(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function extractCoupleTitle(dataJson: string, fallbackSlug: string): string {
  try {
    const parsed = JSON.parse(dataJson) as {
      meta?: { title?: unknown };
    };
    if (
      parsed?.meta &&
      typeof parsed.meta.title === "string" &&
      parsed.meta.title.trim().length > 0
    ) {
      return parsed.meta.title.trim();
    }
  } catch {
    // Ignore malformed JSON in overview extraction
  }
  return fallbackSlug;
}

function toAdminPlanDto(
  row: typeof plans.$inferSelect,
  paidOrderCount: number,
  isMostPopular: boolean,
): AdminPlanDto {
  return {
    id: row.id,
    name: row.name,
    priceIdr: row.priceIdr,
    originalPriceIdr: row.originalPriceIdr ?? null,
    promoLabel: row.promoLabel ?? null,
    durationMonths: row.durationMonths,
    maxPhotos: row.maxPhotos,
    allowCustomMusic: row.allowCustomMusic === 1,
    creditCost: row.creditCost ?? null,
    isActive: row.isActive === 1,
    paidOrderCount,
    isMostPopular,
  };
}

function toAdminPromoDto(row: typeof promoCodes.$inferSelect): AdminPromoDto {
  return {
    id: row.id,
    code: row.code,
    description: row.description,
    discountType: row.discountType,
    discountValue: row.discountValue,
    maxDiscountIdr: row.maxDiscountIdr ?? null,
    minOrderIdr: row.minOrderIdr,
    maxUses: row.maxUses ?? null,
    usedCount: row.usedCount,
    startsAt: row.startsAt ?? null,
    expiresAt: row.expiresAt ?? null,
    isActive: row.isActive === 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toAdminTemplateDto(
  row: typeof templates.$inferSelect,
): AdminTemplateDto {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    thumbnailUrl: row.thumbnailUrl,
    isActive: row.isActive === 1,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
  };
}

export async function getAdminOverview(
  db: Database,
): Promise<AdminOverviewDto> {
  const [userCountRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(users);

  const invitationRows = await db
    .select({
      status: invitations.status,
      count: sql<number>`COUNT(*)`,
    })
    .from(invitations)
    .groupBy(invitations.status);

  const orderRows = await db
    .select({
      status: orders.status,
      count: sql<number>`COUNT(*)`,
      revenueIdr: sql<number>`COALESCE(SUM(${orders.amountIdr}), 0)`,
    })
    .from(orders)
    .groupBy(orders.status);

  const [creditRevenueRow] = await db
    .select({
      revenueIdr: sql<number>`COALESCE(SUM(${creditOrders.amountIdr}), 0)`,
    })
    .from(creditOrders)
    .where(eq(creditOrders.status, "paid"));

  const invCounts = {
    total: 0,
    draft: 0,
    published: 0,
    expired: 0,
    archived: 0,
  };
  for (const row of invitationRows) {
    const cnt = Number(row.count ?? 0);
    invCounts.total += cnt;
    if (row.status === "draft") invCounts.draft = cnt;
    else if (row.status === "published") invCounts.published = cnt;
    else if (row.status === "expired") invCounts.expired = cnt;
    else if (row.status === "archived") invCounts.archived = cnt;
  }

  const orderCounts = {
    total: 0,
    pending: 0,
    paid: 0,
    expired: 0,
    failed: 0,
  };
  let totalRevenueIdr = 0;

  for (const row of orderRows) {
    const cnt = Number(row.count ?? 0);
    orderCounts.total += cnt;
    if (row.status === "pending") orderCounts.pending = cnt;
    else if (row.status === "paid") {
      orderCounts.paid = cnt;
      totalRevenueIdr = Number(row.revenueIdr ?? 0);
    } else if (row.status === "expired") orderCounts.expired = cnt;
    else if (row.status === "failed") orderCounts.failed = cnt;
  }

  totalRevenueIdr += Number(creditRevenueRow?.revenueIdr ?? 0);

  return {
    totalUsers: Number(userCountRow?.count ?? 0),
    invitations: invCounts,
    orders: orderCounts,
    totalPaidOrders: orderCounts.paid,
    totalRevenueIdr,
  };
}

export async function listAdminPlans(db: Database): Promise<AdminPlanDto[]> {
  const [rows, paidCountRows] = await Promise.all([
    db
      .select()
      .from(plans)
      .orderBy(asc(plans.priceIdr), asc(plans.durationMonths), asc(plans.id)),
    db
      .select({
        planId: orders.planId,
        paidCount: sql<number>`COUNT(*)`,
      })
      .from(orders)
      .where(eq(orders.status, "paid"))
      .groupBy(orders.planId),
  ]);

  const paidCountByPlan = new Map<string, number>();
  for (const row of paidCountRows) {
    paidCountByPlan.set(row.planId, Number(row.paidCount ?? 0));
  }

  const mostPopularPlanId = resolveMostPopularPlanId(
    rows.map((row) => ({
      id: row.id,
      priceIdr: row.priceIdr,
      durationMonths: row.durationMonths,
      isActive: row.isActive,
      paidCount: paidCountByPlan.get(row.id) ?? 0,
    })),
  );

  return rows.map((row) =>
    toAdminPlanDto(
      row,
      paidCountByPlan.get(row.id) ?? 0,
      row.id === mostPopularPlanId,
    ),
  );
}

export async function createAdminPlan(params: {
  db: Database;
  admin: AuthUser;
  input: z.infer<typeof CreateAdminPlanInputSchema>;
}): Promise<ServiceResult<{ plan: AdminPlanDto }>> {
  if (
    params.input.originalPriceIdr !== null &&
    params.input.originalPriceIdr <= params.input.priceIdr
  ) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message:
        "Harga coret (originalPriceIdr) harus lebih besar dari harga aktif paket.",
    };
  }

  const [existing] = await params.db
    .select({ id: plans.id })
    .from(plans)
    .where(eq(plans.id, params.input.id))
    .limit(1);

  if (existing) {
    return {
      ok: false,
      status: 409,
      code: "PLAN_ALREADY_EXISTS",
      message: `ID paket "${params.input.id}" sudah terdaftar.`,
    };
  }

  let created: typeof plans.$inferSelect | undefined;
  try {
    const [inserted] = await params.db
      .insert(plans)
      .values({
        id: params.input.id,
        name: params.input.name,
        priceIdr: params.input.priceIdr,
        originalPriceIdr: params.input.originalPriceIdr,
        promoLabel: params.input.promoLabel,
        durationMonths: params.input.durationMonths,
        maxPhotos: params.input.maxPhotos,
        allowCustomMusic: params.input.allowCustomMusic ? 1 : 0,
        creditCost: params.input.creditCost ?? null,
        isActive: params.input.isActive ? 1 : 0,
      })
      .returning();
    created = inserted;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.toLowerCase().includes("unique")) {
      return {
        ok: false,
        status: 409,
        code: "PLAN_ALREADY_EXISTS",
        message: `ID paket "${params.input.id}" sudah terdaftar.`,
      };
    }
    throw err;
  }

  if (!created) {
    return {
      ok: false,
      status: 500,
      code: "PLAN_CREATE_FAILED",
      message: "Gagal membuat paket baru.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.plan.created",
      adminId: params.admin.id,
      planId: created.id,
      priceIdr: created.priceIdr,
      durationMonths: created.durationMonths,
      isActive: created.isActive === 1,
    }),
  );

  return {
    ok: true,
    data: { plan: toAdminPlanDto(created, 0, false) },
  };
}

export async function updateAdminPlan(params: {
  db: Database;
  admin: AuthUser;
  planId: string;
  input: z.infer<typeof UpdateAdminPlanInputSchema>;
}): Promise<ServiceResult<{ plan: AdminPlanDto }>> {
  const [existing] = await params.db
    .select()
    .from(plans)
    .where(eq(plans.id, params.planId))
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "PLAN_NOT_FOUND",
      message: "Paket langganan tidak ditemukan.",
    };
  }

  const effectivePriceIdr = params.input.priceIdr ?? existing.priceIdr;
  const effectiveOriginalPriceIdr =
    params.input.originalPriceIdr !== undefined
      ? params.input.originalPriceIdr
      : existing.originalPriceIdr;

  if (
    effectiveOriginalPriceIdr !== null &&
    effectiveOriginalPriceIdr <= effectivePriceIdr
  ) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message:
        "Harga coret (originalPriceIdr) harus lebih besar dari harga aktif paket.",
    };
  }

  const updateValues: Partial<typeof plans.$inferInsert> = {};
  if (params.input.name !== undefined) updateValues.name = params.input.name;
  if (params.input.priceIdr !== undefined)
    updateValues.priceIdr = params.input.priceIdr;
  if (params.input.originalPriceIdr !== undefined)
    updateValues.originalPriceIdr = params.input.originalPriceIdr;
  if (params.input.promoLabel !== undefined)
    updateValues.promoLabel = params.input.promoLabel;
  if (params.input.durationMonths !== undefined)
    updateValues.durationMonths = params.input.durationMonths;
  if (params.input.maxPhotos !== undefined)
    updateValues.maxPhotos = params.input.maxPhotos;
  if (params.input.allowCustomMusic !== undefined)
    updateValues.allowCustomMusic = params.input.allowCustomMusic ? 1 : 0;
  if (params.input.creditCost !== undefined)
    updateValues.creditCost = params.input.creditCost;
  if (params.input.isActive !== undefined)
    updateValues.isActive = params.input.isActive ? 1 : 0;

  const [updated] = await params.db
    .update(plans)
    .set(updateValues)
    .where(eq(plans.id, existing.id))
    .returning();

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "PLAN_NOT_FOUND",
      message: "Paket langganan tidak ditemukan.",
    };
  }

  const refreshedPlans = await listAdminPlans(params.db);
  const refreshedPlan =
    refreshedPlans.find((item) => item.id === updated.id) ??
    toAdminPlanDto(updated, 0, false);

  console.info(
    JSON.stringify({
      event: "admin.plan.updated",
      adminId: params.admin.id,
      planId: updated.id,
      previousPriceIdr: existing.priceIdr,
      nextPriceIdr: updated.priceIdr,
      isActive: updated.isActive === 1,
    }),
  );

  return {
    ok: true,
    data: { plan: refreshedPlan },
  };
}

export async function deleteAdminPlan(params: {
  db: Database;
  admin: AuthUser;
  planId: string;
}): Promise<ServiceResult<{ deleted: true; id: string }>> {
  const [existing] = await params.db
    .select({ id: plans.id })
    .from(plans)
    .where(eq(plans.id, params.planId))
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "PLAN_NOT_FOUND",
      message: "Paket langganan tidak ditemukan.",
    };
  }

  const [[linkedOrder], [linkedInvitation]] = await Promise.all([
    params.db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.planId, existing.id))
      .limit(1),
    params.db
      .select({ id: invitations.id })
      .from(invitations)
      .where(eq(invitations.planId, existing.id))
      .limit(1),
  ]);

  if (linkedOrder || linkedInvitation) {
    return {
      ok: false,
      status: 409,
      code: "PLAN_IN_USE",
      message:
        "Paket sudah digunakan oleh undangan atau transaksi. Nonaktifkan paket ini saja agar riwayat tetap aman.",
    };
  }

  try {
    await params.db.delete(plans).where(eq(plans.id, existing.id));
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.toLowerCase().includes("foreign key")) {
      return {
        ok: false,
        status: 409,
        code: "PLAN_IN_USE",
        message:
          "Paket sudah digunakan oleh undangan atau transaksi. Nonaktifkan paket ini saja agar riwayat tetap aman.",
      };
    }
    throw err;
  }

  console.info(
    JSON.stringify({
      event: "admin.plan.deleted",
      adminId: params.admin.id,
      planId: existing.id,
    }),
  );

  return {
    ok: true,
    data: { deleted: true, id: existing.id },
  };
}

export async function listAdminTemplates(
  db: Database,
): Promise<AdminTemplateDto[]> {
  const rows = await db
    .select()
    .from(templates)
    .orderBy(asc(templates.sortOrder), asc(templates.id));

  return rows.map(toAdminTemplateDto);
}

export async function updateAdminTemplate(params: {
  db: Database;
  admin: AuthUser;
  templateId: string;
  input: z.infer<typeof UpdateAdminTemplateInputSchema>;
}): Promise<ServiceResult<{ template: AdminTemplateDto }>> {
  const [existing] = await params.db
    .select()
    .from(templates)
    .where(eq(templates.id, params.templateId))
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "TEMPLATE_NOT_FOUND",
      message: "Template tidak ditemukan.",
    };
  }

  const updateValues: Partial<typeof templates.$inferInsert> = {};
  if (params.input.isActive !== undefined)
    updateValues.isActive = params.input.isActive ? 1 : 0;
  if (params.input.sortOrder !== undefined)
    updateValues.sortOrder = params.input.sortOrder;

  const [updated] = await params.db
    .update(templates)
    .set(updateValues)
    .where(eq(templates.id, existing.id))
    .returning();

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "TEMPLATE_NOT_FOUND",
      message: "Template tidak ditemukan.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.template.updated",
      adminId: params.admin.id,
      templateId: updated.id,
      isActive: updated.isActive === 1,
      sortOrder: updated.sortOrder,
    }),
  );

  return {
    ok: true,
    data: { template: toAdminTemplateDto(updated) },
  };
}

async function fetchAdminInvitationById(
  db: Database,
  invitationId: string,
): Promise<AdminInvitationDto | null> {
  const [row] = await db
    .select({
      invitation: invitations,
      ownerName: users.name,
      ownerEmail: users.email,
      templateName: templates.name,
      planName: plans.name,
    })
    .from(invitations)
    .innerJoin(users, eq(invitations.userId, users.id))
    .leftJoin(templates, eq(invitations.templateId, templates.id))
    .leftJoin(plans, eq(invitations.planId, plans.id))
    .where(eq(invitations.id, invitationId))
    .limit(1);

  if (!row) return null;

  return {
    id: row.invitation.id,
    slug: row.invitation.slug,
    status: row.invitation.status,
    templateId: row.invitation.templateId,
    templateName: row.templateName ?? null,
    planId: row.invitation.planId,
    planName: row.planName ?? null,
    ownerId: row.invitation.userId,
    ownerName: row.ownerName,
    ownerEmail: row.ownerEmail,
    coupleTitle: extractCoupleTitle(row.invitation.dataJson, row.invitation.slug),
    publishedAt: row.invitation.publishedAt,
    expiresAt: row.invitation.expiresAt,
    createdAt: row.invitation.createdAt,
    updatedAt: row.invitation.updatedAt,
  };
}

export async function searchAdminInvitations(params: {
  db: Database;
  q?: string;
  status?: "draft" | "published" | "expired" | "archived";
  limit?: number;
}): Promise<AdminInvitationDto[]> {
  const cleanQuery = params.q?.trim().toLowerCase() ?? "";
  const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);

  const conditions = [];
  if (cleanQuery.length > 0) {
    const pattern = `%${escapeSqlLike(cleanQuery)}%`;
    conditions.push(
      or(
        sql`LOWER(${invitations.slug}) LIKE ${pattern} ESCAPE '\\'`,
        sql`LOWER(${users.email}) LIKE ${pattern} ESCAPE '\\'`,
      ),
    );
  }
  if (params.status) {
    conditions.push(eq(invitations.status, params.status));
  }

  const rows = await params.db
    .select({
      invitation: invitations,
      ownerName: users.name,
      ownerEmail: users.email,
      templateName: templates.name,
      planName: plans.name,
    })
    .from(invitations)
    .innerJoin(users, eq(invitations.userId, users.id))
    .leftJoin(templates, eq(invitations.templateId, templates.id))
    .leftJoin(plans, eq(invitations.planId, plans.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(invitations.updatedAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.invitation.id,
    slug: row.invitation.slug,
    status: row.invitation.status,
    templateId: row.invitation.templateId,
    templateName: row.templateName ?? null,
    planId: row.invitation.planId,
    planName: row.planName ?? null,
    ownerId: row.invitation.userId,
    ownerName: row.ownerName,
    ownerEmail: row.ownerEmail,
    coupleTitle: extractCoupleTitle(row.invitation.dataJson, row.invitation.slug),
    publishedAt: row.invitation.publishedAt,
    expiresAt: row.invitation.expiresAt,
    createdAt: row.invitation.createdAt,
    updatedAt: row.invitation.updatedAt,
  }));
}

export async function overrideAdminInvitation(params: {
  db: Database;
  admin: AuthUser;
  invitationId: string;
  input: z.infer<typeof AdminOverrideInvitationInputSchema>;
  now?: Date;
}): Promise<ServiceResult<{ invitation: AdminInvitationDto }>> {
  const [existing] = await params.db
    .select()
    .from(invitations)
    .where(eq(invitations.id, params.invitationId))
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  const now = params.now ?? new Date();
  const nowIso = now.toISOString();

  let nextSlug = existing.slug;
  if (
    params.input.slug !== undefined &&
    params.input.slug.trim() !== existing.slug
  ) {
    const candidateSlug = params.input.slug.trim();
    const slugCheck = validateSlug(candidateSlug);
    if (!slugCheck.valid) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_SLUG",
        message: slugCheck.reason,
      };
    }

    const [conflict] = await params.db
      .select({ id: invitations.id })
      .from(invitations)
      .where(eq(invitations.slug, candidateSlug))
      .limit(1);

    if (conflict && conflict.id !== existing.id) {
      return {
        ok: false,
        status: 409,
        code: "SLUG_TAKEN",
        message: `Slug "${candidateSlug}" sudah digunakan oleh undangan lain.`,
      };
    }
    nextSlug = candidateSlug;
  }

  let nextExpiresAt = existing.expiresAt;
  if (params.input.expiresAt !== undefined) {
    if (params.input.expiresAt === null) {
      nextExpiresAt = null;
    } else {
      const parsedDate = new Date(params.input.expiresAt);
      if (Number.isNaN(parsedDate.getTime())) {
        return {
          ok: false,
          status: 400,
          code: "VALIDATION_ERROR",
          message: "Format tanggal expiresAt tidak valid (gunakan ISO 8601).",
        };
      }
      nextExpiresAt = parsedDate.toISOString();
    }
  } else if (params.input.extendMonths !== undefined) {
    const existingExpiry = existing.expiresAt
      ? new Date(existing.expiresAt)
      : null;
    const baseDate =
      existingExpiry &&
      !Number.isNaN(existingExpiry.getTime()) &&
      existingExpiry.getTime() > now.getTime()
        ? existingExpiry
        : now;
    nextExpiresAt = addMonthsUtc(
      baseDate,
      params.input.extendMonths,
    ).toISOString();
  }

  const nextStatus =
    params.input.status ??
    (params.input.extendMonths !== undefined &&
    (existing.status === "draft" || existing.status === "expired")
      ? "published"
      : existing.status);

  const nextPublishedAt =
    nextStatus === "published" && !existing.publishedAt
      ? nowIso
      : existing.publishedAt;

  await params.db
    .update(invitations)
    .set({
      slug: nextSlug,
      status: nextStatus,
      expiresAt: nextExpiresAt,
      publishedAt: nextPublishedAt,
      updatedAt: nowIso,
    })
    .where(eq(invitations.id, existing.id));

  const updatedDto = await fetchAdminInvitationById(params.db, existing.id);
  if (!updatedDto) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan setelah pembaruan.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.invitation.override",
      adminId: params.admin.id,
      invitationId: existing.id,
      previousSlug: existing.slug,
      nextSlug,
      previousStatus: existing.status,
      nextStatus,
      previousExpiresAt: existing.expiresAt,
      nextExpiresAt,
    }),
  );

  return {
    ok: true,
    data: { invitation: updatedDto },
  };
}

export async function listAdminOrders(params: {
  db: Database;
  status?: "pending" | "paid" | "expired" | "failed";
  q?: string;
  limit?: number;
}): Promise<AdminOrderDto[]> {
  const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
  const cleanQuery = params.q?.trim().toLowerCase() ?? "";

  const conditions = [];
  if (params.status) {
    conditions.push(eq(orders.status, params.status));
  }
  if (cleanQuery.length > 0) {
    const pattern = `%${escapeSqlLike(cleanQuery)}%`;
    conditions.push(
      or(
        sql`LOWER(${orders.orderCode}) LIKE ${pattern} ESCAPE '\\'`,
        sql`LOWER(COALESCE(${orders.gatewayRef}, '')) LIKE ${pattern} ESCAPE '\\'`,
        sql`LOWER(${users.email}) LIKE ${pattern} ESCAPE '\\'`,
        sql`LOWER(${invitations.slug}) LIKE ${pattern} ESCAPE '\\'`,
      ),
    );
  }

  const rows = await params.db
    .select({
      order: orders,
      customerName: users.name,
      customerEmail: users.email,
      invitationSlug: invitations.slug,
      planName: plans.name,
    })
    .from(orders)
    .innerJoin(users, eq(orders.userId, users.id))
    .innerJoin(invitations, eq(orders.invitationId, invitations.id))
    .innerJoin(plans, eq(orders.planId, plans.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(orders.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.order.id,
    orderCode: row.order.orderCode,
    userId: row.order.userId,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    invitationId: row.order.invitationId,
    invitationSlug: row.invitationSlug,
    planId: row.order.planId,
    planName: row.planName,
    orderType: row.order.orderType,
    amountIdr: row.order.amountIdr,
    creditsUsed: row.order.creditsUsed,
    promoCode: row.order.promoCode ?? null,
    discountIdr: row.order.discountIdr,
    paymentGateway: row.order.paymentGateway,
    paymentMethod: row.order.paymentMethod,
    status: row.order.status,
    gatewayRef: row.order.gatewayRef,
    checkoutUrl: row.order.checkoutUrl,
    paidAt: row.order.paidAt,
    createdAt: row.order.createdAt,
    updatedAt: row.order.updatedAt,
  }));
}

function validatePromoBusinessRules(params: {
  discountType: "percent" | "fixed";
  discountValue: number;
  startsAt: string | null;
  expiresAt: string | null;
}):
  | { ok: true; startsAtIso: string | null; expiresAtIso: string | null }
  | { ok: false; message: string } {
  if (params.discountType === "percent") {
    if (params.discountValue < 1 || params.discountValue > 90) {
      return {
        ok: false,
        message: "Diskon persentase wajib antara 1% hingga 90%.",
      };
    }
  } else {
    if (params.discountValue < 1000 || params.discountValue > 100_000_000) {
      return {
        ok: false,
        message: "Diskon nominal tetap wajib antara Rp 1.000 hingga Rp 100.000.000.",
      };
    }
  }

  let startsAtIso: string | null = null;
  if (params.startsAt !== null) {
    const d = new Date(params.startsAt);
    if (Number.isNaN(d.getTime())) {
      return {
        ok: false,
        message: "Format tanggal mulai (startsAt) tidak valid.",
      };
    }
    startsAtIso = d.toISOString();
  }

  let expiresAtIso: string | null = null;
  if (params.expiresAt !== null) {
    const d = new Date(params.expiresAt);
    if (Number.isNaN(d.getTime())) {
      return {
        ok: false,
        message: "Format tanggal berakhir (expiresAt) tidak valid.",
      };
    }
    expiresAtIso = d.toISOString();
  }

  if (
    startsAtIso !== null &&
    expiresAtIso !== null &&
    new Date(expiresAtIso).getTime() <= new Date(startsAtIso).getTime()
  ) {
    return {
      ok: false,
      message: "Tanggal berakhir voucher harus setelah tanggal mulai.",
    };
  }

  return { ok: true, startsAtIso, expiresAtIso };
}

export async function listAdminPromos(db: Database): Promise<AdminPromoDto[]> {
  const rows = await db
    .select()
    .from(promoCodes)
    .orderBy(desc(promoCodes.createdAt), desc(promoCodes.id));

  return rows.map(toAdminPromoDto);
}

export async function createAdminPromo(params: {
  db: Database;
  admin: AuthUser;
  input: z.infer<typeof CreateAdminPromoInputSchema>;
  now?: Date;
}): Promise<ServiceResult<{ promo: AdminPromoDto }>> {
  const validation = validatePromoBusinessRules({
    discountType: params.input.discountType,
    discountValue: params.input.discountValue,
    startsAt: params.input.startsAt,
    expiresAt: params.input.expiresAt,
  });
  if (!validation.ok) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: validation.message,
    };
  }

  const [existing] = await params.db
    .select({ id: promoCodes.id })
    .from(promoCodes)
    .where(eq(promoCodes.code, params.input.code))
    .limit(1);

  if (existing) {
    return {
      ok: false,
      status: 409,
      code: "PROMO_CODE_EXISTS",
      message: `Kode voucher "${params.input.code}" sudah terdaftar.`,
    };
  }

  const nowIso = (params.now ?? new Date()).toISOString();

  let created: typeof promoCodes.$inferSelect | undefined;
  try {
    const [inserted] = await params.db
      .insert(promoCodes)
      .values({
        id: crypto.randomUUID(),
        code: params.input.code,
        description: params.input.description,
        discountType: params.input.discountType,
        discountValue: params.input.discountValue,
        maxDiscountIdr:
          params.input.discountType === "percent"
            ? params.input.maxDiscountIdr
            : null,
        minOrderIdr: params.input.minOrderIdr,
        maxUses: params.input.maxUses,
        usedCount: 0,
        startsAt: validation.startsAtIso,
        expiresAt: validation.expiresAtIso,
        isActive: params.input.isActive ? 1 : 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();
    created = inserted;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.toLowerCase().includes("unique")) {
      return {
        ok: false,
        status: 409,
        code: "PROMO_CODE_EXISTS",
        message: `Kode voucher "${params.input.code}" sudah terdaftar.`,
      };
    }
    throw err;
  }

  if (!created) {
    return {
      ok: false,
      status: 500,
      code: "PROMO_CREATE_FAILED",
      message: "Gagal membuat kode voucher.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.promo.created",
      adminId: params.admin.id,
      promoId: created.id,
      code: created.code,
      discountType: created.discountType,
      discountValue: created.discountValue,
    }),
  );

  return {
    ok: true,
    data: { promo: toAdminPromoDto(created) },
  };
}

export async function updateAdminPromo(params: {
  db: Database;
  admin: AuthUser;
  promoId: string;
  input: z.infer<typeof UpdateAdminPromoInputSchema>;
  now?: Date;
}): Promise<ServiceResult<{ promo: AdminPromoDto }>> {
  const [existing] = await params.db
    .select()
    .from(promoCodes)
    .where(eq(promoCodes.id, params.promoId))
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "PROMO_NOT_FOUND",
      message: "Kode voucher tidak ditemukan.",
    };
  }

  const nextType = params.input.discountType ?? existing.discountType;
  const nextValue = params.input.discountValue ?? existing.discountValue;
  const nextStartsAt =
    params.input.startsAt !== undefined ? params.input.startsAt : existing.startsAt;
  const nextExpiresAt =
    params.input.expiresAt !== undefined
      ? params.input.expiresAt
      : existing.expiresAt;

  const validation = validatePromoBusinessRules({
    discountType: nextType,
    discountValue: nextValue,
    startsAt: nextStartsAt,
    expiresAt: nextExpiresAt,
  });
  if (!validation.ok) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: validation.message,
    };
  }

  if (params.input.code !== undefined && params.input.code !== existing.code) {
    const [conflict] = await params.db
      .select({ id: promoCodes.id })
      .from(promoCodes)
      .where(eq(promoCodes.code, params.input.code))
      .limit(1);

    if (conflict && conflict.id !== existing.id) {
      return {
        ok: false,
        status: 409,
        code: "PROMO_CODE_EXISTS",
        message: `Kode voucher "${params.input.code}" sudah terdaftar.`,
      };
    }
  }

  const nowIso = (params.now ?? new Date()).toISOString();
  const updateValues: Partial<typeof promoCodes.$inferInsert> = {
    updatedAt: nowIso,
  };

  if (params.input.code !== undefined) updateValues.code = params.input.code;
  if (params.input.description !== undefined)
    updateValues.description = params.input.description;
  if (params.input.discountType !== undefined)
    updateValues.discountType = params.input.discountType;
  if (params.input.discountValue !== undefined)
    updateValues.discountValue = params.input.discountValue;
  if (params.input.maxDiscountIdr !== undefined) {
    updateValues.maxDiscountIdr =
      nextType === "percent" ? params.input.maxDiscountIdr : null;
  } else if (nextType === "fixed") {
    updateValues.maxDiscountIdr = null;
  }
  if (params.input.minOrderIdr !== undefined)
    updateValues.minOrderIdr = params.input.minOrderIdr;
  if (params.input.maxUses !== undefined)
    updateValues.maxUses = params.input.maxUses;
  if (params.input.startsAt !== undefined)
    updateValues.startsAt = validation.startsAtIso;
  if (params.input.expiresAt !== undefined)
    updateValues.expiresAt = validation.expiresAtIso;
  if (params.input.isActive !== undefined)
    updateValues.isActive = params.input.isActive ? 1 : 0;

  const [updated] = await params.db
    .update(promoCodes)
    .set(updateValues)
    .where(eq(promoCodes.id, existing.id))
    .returning();

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "PROMO_NOT_FOUND",
      message: "Kode voucher tidak ditemukan.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.promo.updated",
      adminId: params.admin.id,
      promoId: updated.id,
      code: updated.code,
      isActive: updated.isActive === 1,
    }),
  );

  return {
    ok: true,
    data: { promo: toAdminPromoDto(updated) },
  };
}

export async function deleteAdminPromo(params: {
  db: Database;
  admin: AuthUser;
  promoId: string;
}): Promise<ServiceResult<{ deleted: true; id: string }>> {
  const deletedRows = await params.db
    .delete(promoCodes)
    .where(eq(promoCodes.id, params.promoId))
    .returning({ id: promoCodes.id, code: promoCodes.code });

  const deleted = deletedRows[0];
  if (!deleted) {
    return {
      ok: false,
      status: 404,
      code: "PROMO_NOT_FOUND",
      message: "Kode voucher tidak ditemukan.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.promo.deleted",
      adminId: params.admin.id,
      promoId: deleted.id,
      code: deleted.code,
    }),
  );

  return {
    ok: true,
    data: { deleted: true, id: deleted.id },
  };
}

export async function listAdminUsers(params: {
  db: Database;
  q?: string;
  partnersOnly?: boolean;
  limit?: number;
}): Promise<AdminUserDto[]> {
  const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
  const cleanQuery = params.q?.trim().toLowerCase() ?? "";

  const conditions = [];
  if (cleanQuery.length > 0) {
    const pattern = `%${escapeSqlLike(cleanQuery)}%`;
    conditions.push(
      or(
        sql`LOWER(${users.email}) LIKE ${pattern} ESCAPE '\\'`,
        sql`LOWER(${users.name}) LIKE ${pattern} ESCAPE '\\'`,
        sql`LOWER(COALESCE(${users.partnerName}, '')) LIKE ${pattern} ESCAPE '\\'`,
      ),
    );
  }

  if (params.partnersOnly) {
    conditions.push(
      and(isNotNull(users.partnerName), ne(users.partnerName, "")),
    );
  }

  const rows = await params.db
    .select({
      user: users,
      invitationCount: sql<number>`COUNT(${invitations.id})`,
    })
    .from(users)
    .leftJoin(invitations, eq(invitations.userId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(users.id)
    .orderBy(desc(users.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.user.id,
    email: row.user.email,
    name: row.user.name,
    role: row.user.role,
    partnerName: row.user.partnerName ?? null,
    partnerUrl: row.user.partnerUrl ?? null,
    canSelfCobrand: row.user.canSelfCobrand === 1,
    creditBalance: row.user.creditBalance,
    invitationCount: Number(row.invitationCount ?? 0),
    createdAt: row.user.createdAt,
  }));
}

export async function updateAdminUserPartner(params: {
  db: Database;
  admin: AuthUser;
  userId: string;
  input: z.infer<typeof UpdateAdminUserPartnerInputSchema>;
  now?: Date;
}): Promise<ServiceResult<{ user: AdminUserDto }>> {
  const [existing] = await params.db
    .select()
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "USER_NOT_FOUND",
      message: "Akun pengguna tidak ditemukan.",
    };
  }

  const nextPartnerName =
    params.input.partnerName !== undefined
      ? params.input.partnerName
      : existing.partnerName;
  const nextPartnerUrl =
    nextPartnerName === null
      ? null
      : params.input.partnerUrl !== undefined
        ? params.input.partnerUrl
        : existing.partnerUrl;
  const nextCanSelfCobrand =
    params.input.canSelfCobrand !== undefined
      ? params.input.canSelfCobrand
        ? 1
        : 0
      : existing.canSelfCobrand;
  const nowIso = (params.now ?? new Date()).toISOString();

  await params.db
    .update(users)
    .set({
      partnerName: nextPartnerName,
      partnerUrl: nextPartnerUrl,
      canSelfCobrand: nextCanSelfCobrand,
      updatedAt: nowIso,
    })
    .where(eq(users.id, existing.id));

  const [updatedRow] = await params.db
    .select({
      user: users,
      invitationCount: sql<number>`COUNT(${invitations.id})`,
    })
    .from(users)
    .leftJoin(invitations, eq(invitations.userId, users.id))
    .where(eq(users.id, existing.id))
    .groupBy(users.id)
    .limit(1);

  if (!updatedRow) {
    return {
      ok: false,
      status: 404,
      code: "USER_NOT_FOUND",
      message: "Akun pengguna tidak ditemukan.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.user.partner_updated",
      adminId: params.admin.id,
      targetUserId: existing.id,
      partnerEnabled: nextPartnerName !== null,
      canSelfCobrand: nextCanSelfCobrand === 1,
    }),
  );

  return {
    ok: true,
    data: {
      user: {
        id: updatedRow.user.id,
        email: updatedRow.user.email,
        name: updatedRow.user.name,
        role: updatedRow.user.role,
        partnerName: updatedRow.user.partnerName ?? null,
        partnerUrl: updatedRow.user.partnerUrl ?? null,
        canSelfCobrand: updatedRow.user.canSelfCobrand === 1,
        creditBalance: updatedRow.user.creditBalance,
        invitationCount: Number(updatedRow.invitationCount ?? 0),
        createdAt: updatedRow.user.createdAt,
      },
    },
  };
}

function toAdminCreditBundleDto(
  row: typeof creditBundles.$inferSelect,
  paidOrderCount: number,
): AdminCreditBundleDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    credits: row.credits,
    priceIdr: row.priceIdr,
    originalPriceIdr: row.originalPriceIdr ?? null,
    promoLabel: row.promoLabel ?? null,
    isActive: row.isActive === 1,
    paidOrderCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listAdminCreditBundles(
  db: Database,
): Promise<AdminCreditBundleDto[]> {
  const [rows, paidCountRows] = await Promise.all([
    db
      .select()
      .from(creditBundles)
      .orderBy(asc(creditBundles.credits), asc(creditBundles.priceIdr), asc(creditBundles.id)),
    db
      .select({
        bundleId: creditOrders.bundleId,
        paidCount: sql<number>`COUNT(*)`,
      })
      .from(creditOrders)
      .where(eq(creditOrders.status, "paid"))
      .groupBy(creditOrders.bundleId),
  ]);

  const paidCountMap = new Map<string, number>();
  for (const row of paidCountRows) {
    paidCountMap.set(row.bundleId, Number(row.paidCount ?? 0));
  }

  return rows.map((row) =>
    toAdminCreditBundleDto(row, paidCountMap.get(row.id) ?? 0),
  );
}

export async function createAdminCreditBundle(params: {
  db: Database;
  admin: AuthUser;
  input: z.infer<typeof CreateAdminCreditBundleInputSchema>;
  now?: Date;
}): Promise<ServiceResult<{ bundle: AdminCreditBundleDto }>> {
  if (
    params.input.originalPriceIdr !== null &&
    params.input.originalPriceIdr <= params.input.priceIdr
  ) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message:
        "Harga coret (originalPriceIdr) harus lebih besar dari harga aktif bundle.",
    };
  }

  const [existing] = await params.db
    .select({ id: creditBundles.id })
    .from(creditBundles)
    .where(eq(creditBundles.id, params.input.id))
    .limit(1);

  if (existing) {
    return {
      ok: false,
      status: 409,
      code: "BUNDLE_ALREADY_EXISTS",
      message: `ID bundle "${params.input.id}" sudah terdaftar.`,
    };
  }

  const nowIso = (params.now ?? new Date()).toISOString();
  let created: typeof creditBundles.$inferSelect | undefined;
  try {
    const [inserted] = await params.db
      .insert(creditBundles)
      .values({
        id: params.input.id,
        name: params.input.name,
        description: params.input.description,
        credits: params.input.credits,
        priceIdr: params.input.priceIdr,
        originalPriceIdr: params.input.originalPriceIdr,
        promoLabel: params.input.promoLabel,
        isActive: params.input.isActive ? 1 : 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();
    created = inserted;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.toLowerCase().includes("unique")) {
      return {
        ok: false,
        status: 409,
        code: "BUNDLE_ALREADY_EXISTS",
        message: `ID bundle "${params.input.id}" sudah terdaftar.`,
      };
    }
    throw err;
  }

  if (!created) {
    return {
      ok: false,
      status: 500,
      code: "BUNDLE_CREATE_FAILED",
      message: "Gagal membuat bundle kredit baru.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.credit_bundle.created",
      adminId: params.admin.id,
      bundleId: created.id,
      credits: created.credits,
      priceIdr: created.priceIdr,
    }),
  );

  return {
    ok: true,
    data: { bundle: toAdminCreditBundleDto(created, 0) },
  };
}

export async function updateAdminCreditBundle(params: {
  db: Database;
  admin: AuthUser;
  bundleId: string;
  input: z.infer<typeof UpdateAdminCreditBundleInputSchema>;
  now?: Date;
}): Promise<ServiceResult<{ bundle: AdminCreditBundleDto }>> {
  const [existing] = await params.db
    .select()
    .from(creditBundles)
    .where(eq(creditBundles.id, params.bundleId))
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "BUNDLE_NOT_FOUND",
      message: "Paket bundling kredit tidak ditemukan.",
    };
  }

  const effectivePriceIdr = params.input.priceIdr ?? existing.priceIdr;
  const effectiveOriginalPriceIdr =
    params.input.originalPriceIdr !== undefined
      ? params.input.originalPriceIdr
      : existing.originalPriceIdr;

  if (
    effectiveOriginalPriceIdr !== null &&
    effectiveOriginalPriceIdr <= effectivePriceIdr
  ) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message:
        "Harga coret (originalPriceIdr) harus lebih besar dari harga aktif bundle.",
    };
  }

  const nowIso = (params.now ?? new Date()).toISOString();
  const updateValues: Partial<typeof creditBundles.$inferInsert> = {
    updatedAt: nowIso,
  };
  if (params.input.name !== undefined) updateValues.name = params.input.name;
  if (params.input.description !== undefined)
    updateValues.description = params.input.description;
  if (params.input.credits !== undefined)
    updateValues.credits = params.input.credits;
  if (params.input.priceIdr !== undefined)
    updateValues.priceIdr = params.input.priceIdr;
  if (params.input.originalPriceIdr !== undefined)
    updateValues.originalPriceIdr = params.input.originalPriceIdr;
  if (params.input.promoLabel !== undefined)
    updateValues.promoLabel = params.input.promoLabel;
  if (params.input.isActive !== undefined)
    updateValues.isActive = params.input.isActive ? 1 : 0;

  const [updated] = await params.db
    .update(creditBundles)
    .set(updateValues)
    .where(eq(creditBundles.id, existing.id))
    .returning();

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "BUNDLE_NOT_FOUND",
      message: "Paket bundling kredit tidak ditemukan.",
    };
  }

  const refreshed = await listAdminCreditBundles(params.db);
  const dto =
    refreshed.find((b) => b.id === updated.id) ??
    toAdminCreditBundleDto(updated, 0);

  console.info(
    JSON.stringify({
      event: "admin.credit_bundle.updated",
      adminId: params.admin.id,
      bundleId: updated.id,
      credits: updated.credits,
      priceIdr: updated.priceIdr,
    }),
  );

  return {
    ok: true,
    data: { bundle: dto },
  };
}

export async function deleteAdminCreditBundle(params: {
  db: Database;
  admin: AuthUser;
  bundleId: string;
}): Promise<ServiceResult<{ deleted: true; id: string }>> {
  const [existing] = await params.db
    .select({ id: creditBundles.id })
    .from(creditBundles)
    .where(eq(creditBundles.id, params.bundleId))
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "BUNDLE_NOT_FOUND",
      message: "Paket bundling kredit tidak ditemukan.",
    };
  }

  const [usedOrder] = await params.db
    .select({ id: creditOrders.id })
    .from(creditOrders)
    .where(eq(creditOrders.bundleId, existing.id))
    .limit(1);

  if (usedOrder) {
    return {
      ok: false,
      status: 409,
      code: "BUNDLE_IN_USE",
      message:
        "Bundle kredit tidak dapat dihapus karena sudah pernah dibeli oleh mitra. Nonaktifkan status aktifnya sebagai gantinya.",
    };
  }

  await params.db
    .delete(creditBundles)
    .where(eq(creditBundles.id, existing.id));

  console.info(
    JSON.stringify({
      event: "admin.credit_bundle.deleted",
      adminId: params.admin.id,
      bundleId: existing.id,
    }),
  );

  return {
    ok: true,
    data: { deleted: true, id: existing.id },
  };
}

export async function adjustAdminUserCredits(params: {
  db: Database;
  rawDb: D1Database;
  admin: AuthUser;
  userId: string;
  input: z.infer<typeof AdjustAdminUserCreditsInputSchema>;
  now?: Date;
}): Promise<
  ServiceResult<{
    user: AdminUserDto;
    transaction: {
      id: string;
      type: "admin_adjustment";
      delta: number;
      balanceAfter: number;
      note: string;
      createdAt: string;
    };
  }>
> {
  const [targetUser] = await params.db
    .select({ id: users.id, creditBalance: users.creditBalance })
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);

  if (!targetUser) {
    return {
      ok: false,
      status: 404,
      code: "USER_NOT_FOUND",
      message: "Akun pengguna tidak ditemukan.",
    };
  }

  const nowIso = (params.now ?? new Date()).toISOString();
  const delta = params.input.delta;

  const updateRes = await params.rawDb
    .prepare(
      `UPDATE users
       SET credit_balance = credit_balance + ?, updated_at = ?
       WHERE id = ? AND credit_balance + ? >= 0`,
    )
    .bind(delta, nowIso, targetUser.id, delta)
    .run();

  if (Number(updateRes.meta?.changes ?? 0) === 0) {
    return {
      ok: false,
      status: 400,
      code: "INSUFFICIENT_CREDITS",
      message: "Saldo kredit tidak boleh menjadi negatif setelah penyesuaian.",
    };
  }

  const ledgerId = crypto.randomUUID();
  await params.rawDb
    .prepare(
      `INSERT INTO credit_transactions
         (id, user_id, type, delta, balance_after, reference_id, note, created_at)
       SELECT ?, ?, 'admin_adjustment', ?, credit_balance, ?, ?, ?
       FROM users
       WHERE id = ?`,
    )
    .bind(
      ledgerId,
      targetUser.id,
      delta,
      params.admin.id,
      params.input.note,
      nowIso,
      targetUser.id,
    )
    .run();

  const [updatedRow] = await params.db
    .select({
      user: users,
      invitationCount: sql<number>`COUNT(${invitations.id})`,
    })
    .from(users)
    .leftJoin(invitations, eq(invitations.userId, users.id))
    .where(eq(users.id, targetUser.id))
    .groupBy(users.id)
    .limit(1);

  const [ledgerRow] = await params.db
    .select()
    .from(creditTransactions)
    .where(eq(creditTransactions.id, ledgerId))
    .limit(1);

  if (!updatedRow || !ledgerRow) {
    return {
      ok: false,
      status: 500,
      code: "CREDIT_ADJUSTMENT_FAILED",
      message: "Gagal membaca hasil penyesuaian kredit.",
    };
  }

  console.info(
    JSON.stringify({
      event: "admin.user.credits_adjusted",
      adminId: params.admin.id,
      targetUserId: targetUser.id,
      delta,
      balanceAfter: updatedRow.user.creditBalance,
    }),
  );

  return {
    ok: true,
    data: {
      user: {
        id: updatedRow.user.id,
        email: updatedRow.user.email,
        name: updatedRow.user.name,
        role: updatedRow.user.role,
        partnerName: updatedRow.user.partnerName ?? null,
        partnerUrl: updatedRow.user.partnerUrl ?? null,
        canSelfCobrand: updatedRow.user.canSelfCobrand === 1,
        creditBalance: updatedRow.user.creditBalance,
        invitationCount: Number(updatedRow.invitationCount ?? 0),
        createdAt: updatedRow.user.createdAt,
      },
      transaction: {
        id: ledgerRow.id,
        type: "admin_adjustment",
        delta: ledgerRow.delta,
        balanceAfter: ledgerRow.balanceAfter,
        note: ledgerRow.note,
        createdAt: ledgerRow.createdAt,
      },
    },
  };
}

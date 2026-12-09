import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import { addMonthsUtc } from "@/core/pricing/lifecycle";
import { validateSlug } from "@/core/security/slug";
import type { Database } from "@/db/client";
import { invitations, orders, plans, templates, users } from "@/db/schema";
import type { AuthUser, ServiceResult } from "@/services/auth/service";

const booleanOrBitSchema = z
  .union([z.boolean(), z.literal(0), z.literal(1)])
  .transform((val) => Boolean(val));

export const UpdateAdminPlanInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama paket wajib diisi.")
      .max(100, "Nama paket maksimal 100 karakter.")
      .optional(),
    priceIdr: z
      .number({ error: "Harga paket harus berupa angka bulat." })
      .int("Harga paket harus berupa bilangan bulat IDR.")
      .min(1, "Harga paket harus lebih dari 0 IDR.")
      .max(100_000_000, "Harga paket maksimal Rp 100.000.000.")
      .optional(),
    durationMonths: z
      .number({ error: "Durasi harus berupa angka bulat." })
      .int("Durasi harus berupa bilangan bulat.")
      .min(1, "Durasi minimal 1 bulan.")
      .max(120, "Durasi maksimal 120 bulan.")
      .optional(),
    maxPhotos: z
      .number({ error: "Kuota foto harus berupa angka bulat." })
      .int("Kuota foto harus berupa bilangan bulat.")
      .min(1, "Kuota foto minimal 1.")
      .max(100, "Kuota foto maksimal 100.")
      .optional(),
    allowCustomMusic: booleanOrBitSchema.optional(),
    isActive: booleanOrBitSchema.optional(),
  })
  .refine(
    (val) =>
      val.name !== undefined ||
      val.priceIdr !== undefined ||
      val.durationMonths !== undefined ||
      val.maxPhotos !== undefined ||
      val.allowCustomMusic !== undefined ||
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
  durationMonths: number;
  maxPhotos: number;
  allowCustomMusic: boolean;
  isActive: boolean;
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
  paymentGateway: string;
  paymentMethod: string;
  status: "pending" | "paid" | "expired" | "failed";
  gatewayRef: string | null;
  checkoutUrl: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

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

function toAdminPlanDto(row: typeof plans.$inferSelect): AdminPlanDto {
  return {
    id: row.id,
    name: row.name,
    priceIdr: row.priceIdr,
    durationMonths: row.durationMonths,
    maxPhotos: row.maxPhotos,
    allowCustomMusic: row.allowCustomMusic === 1,
    isActive: row.isActive === 1,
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

  return {
    totalUsers: Number(userCountRow?.count ?? 0),
    invitations: invCounts,
    orders: orderCounts,
    totalPaidOrders: orderCounts.paid,
    totalRevenueIdr,
  };
}

export async function listAdminPlans(db: Database): Promise<AdminPlanDto[]> {
  const rows = await db
    .select()
    .from(plans)
    .orderBy(asc(plans.durationMonths), asc(plans.id));

  return rows.map(toAdminPlanDto);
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

  const updateValues: Partial<typeof plans.$inferInsert> = {};
  if (params.input.name !== undefined) updateValues.name = params.input.name;
  if (params.input.priceIdr !== undefined)
    updateValues.priceIdr = params.input.priceIdr;
  if (params.input.durationMonths !== undefined)
    updateValues.durationMonths = params.input.durationMonths;
  if (params.input.maxPhotos !== undefined)
    updateValues.maxPhotos = params.input.maxPhotos;
  if (params.input.allowCustomMusic !== undefined)
    updateValues.allowCustomMusic = params.input.allowCustomMusic ? 1 : 0;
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
    data: { plan: toAdminPlanDto(updated) },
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

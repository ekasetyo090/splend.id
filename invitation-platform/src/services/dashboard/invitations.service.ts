import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  InvitationDataSchema,
  type InvitationData,
} from "@/core/schemas/invitation";
import { DEFAULT_MAX_PHOTOS } from "@/core/security/media";
import { validateSlug } from "@/core/security/slug";
import type { Database } from "@/db/client";
import {
  invitations,
  mediaAssets,
  plans,
  templates,
} from "@/db/schema";
import type { AuthUser, ServiceResult } from "@/services/auth/service";
import {
  getTemplateDefinition,
  isValidTemplateId,
} from "@/templates/registry";

export const CreateInvitationInputSchema = z.object({
  templateId: z.string().min(1, "Template wajib dipilih."),
  slug: z.string().min(1, "Slug undangan wajib diisi."),
  data: InvitationDataSchema.optional(),
});

export const UpdateInvitationInputSchema = z.object({
  templateId: z.string().min(1).optional(),
  slug: z.string().min(1).optional(),
  data: InvitationDataSchema.optional(),
});

export type InvitationRow = typeof invitations.$inferSelect;
export type MediaAssetRow = typeof mediaAssets.$inferSelect;

export interface PlanLimits {
  planId: string | null;
  planName: string;
  maxPhotos: number;
  allowCustomMusic: boolean;
}

export interface InvitationDto {
  id: string;
  userId: string;
  templateId: string;
  planId: string | null;
  slug: string;
  status: "draft" | "published" | "expired" | "archived";
  data: InvitationData;
  publishedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MediaAssetDto {
  id: string;
  invitationId: string;
  r2Key: string;
  url: string;
  previewUrl: string;
  assetType: "image" | "audio";
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export function buildMediaPublicUrl(baseUrl: string, r2Key: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const httpsBase = cleanBase.startsWith("http://")
    ? `https://${cleanBase.slice("http://".length)}`
    : cleanBase.startsWith("https://")
      ? cleanBase
      : `https://${cleanBase}`;
  return `${httpsBase}/api/media/${r2Key}`;
}

export function toInvitationDto(row: InvitationRow): InvitationDto {
  let parsed: InvitationData | null = null;
  try {
    const raw: unknown = JSON.parse(row.dataJson);
    const result = InvitationDataSchema.safeParse(raw);
    if (result.success) {
      parsed = result.data;
    }
  } catch {
    parsed = null;
  }

  const fallback =
    getTemplateDefinition(row.templateId)?.dummyData ??
    getTemplateDefinition("the-wedding-times")!.dummyData;

  return {
    id: row.id,
    userId: row.userId,
    templateId: row.templateId,
    planId: row.planId,
    slug: row.slug,
    status: row.status,
    data: parsed ?? structuredClone(fallback),
    publishedAt: row.publishedAt,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toMediaAssetDto(
  row: MediaAssetRow,
  baseUrl: string,
): MediaAssetDto {
  return {
    id: row.id,
    invitationId: row.invitationId,
    r2Key: row.r2Key,
    url: buildMediaPublicUrl(baseUrl, row.r2Key),
    previewUrl: `/api/media/${row.r2Key}`,
    assetType: row.assetType,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt,
  };
}

/**
 * Queries an invitation scoped strictly to `user_id = user.id` (unless role === "admin")
 * to prevent IDOR across all dashboard endpoints.
 */
export async function findOwnedInvitation(
  db: Database,
  invitationId: string,
  user: AuthUser,
): Promise<InvitationRow | null> {
  const condition =
    user.role === "admin"
      ? eq(invitations.id, invitationId)
      : and(eq(invitations.id, invitationId), eq(invitations.userId, user.id));

  const [row] = await db.select().from(invitations).where(condition).limit(1);
  return row ?? null;
}

export async function getInvitationPlanLimits(
  db: Database,
  planId: string | null,
): Promise<PlanLimits> {
  if (!planId) {
    return {
      planId: null,
      planName: "Draft (Kuota Dasar)",
      maxPhotos: DEFAULT_MAX_PHOTOS,
      allowCustomMusic: true,
    };
  }

  const [plan] = await db
    .select()
    .from(plans)
    .where(eq(plans.id, planId))
    .limit(1);

  if (!plan) {
    return {
      planId,
      planName: "Draft (Kuota Dasar)",
      maxPhotos: DEFAULT_MAX_PHOTOS,
      allowCustomMusic: true,
    };
  }

  return {
    planId: plan.id,
    planName: plan.name,
    maxPhotos: plan.maxPhotos,
    allowCustomMusic: plan.allowCustomMusic === 1,
  };
}

export async function listUserInvitations(
  db: Database,
  user: AuthUser,
): Promise<InvitationDto[]> {
  const rows =
    user.role === "admin"
      ? await db.select().from(invitations).orderBy(desc(invitations.updatedAt))
      : await db
          .select()
          .from(invitations)
          .where(eq(invitations.userId, user.id))
          .orderBy(desc(invitations.updatedAt));

  return rows.map(toInvitationDto);
}

export async function createInvitationDraft(params: {
  db: Database;
  user: AuthUser;
  templateId: string;
  slug: string;
  data?: InvitationData;
  now?: Date;
}): Promise<ServiceResult<{ invitation: InvitationDto }>> {
  const { db, user } = params;
  const nowIso = (params.now ?? new Date()).toISOString();

  if (!isValidTemplateId(params.templateId)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_TEMPLATE",
      message: "Template yang dipilih tidak tersedia.",
    };
  }

  const [activeTpl] = await db
    .select({ id: templates.id })
    .from(templates)
    .where(and(eq(templates.id, params.templateId), eq(templates.isActive, 1)))
    .limit(1);

  if (!activeTpl) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_TEMPLATE",
      message: "Template tidak aktif atau tidak ditemukan.",
    };
  }

  const normalizedSlug = params.slug.trim();
  const slugCheck = validateSlug(normalizedSlug);
  if (!slugCheck.valid) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SLUG",
      message: slugCheck.reason,
    };
  }

  const [existingSlug] = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(eq(invitations.slug, normalizedSlug))
    .limit(1);

  if (existingSlug) {
    return {
      ok: false,
      status: 409,
      code: "SLUG_TAKEN",
      message: `Slug "${normalizedSlug}" sudah digunakan. Silakan pilih slug lain.`,
    };
  }

  const tplDef = getTemplateDefinition(params.templateId)!;
  const initialData = params.data ?? structuredClone(tplDef.dummyData);

  const [created] = await db
    .insert(invitations)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      templateId: params.templateId,
      planId: null,
      slug: normalizedSlug,
      status: "draft",
      dataJson: JSON.stringify(initialData),
      publishedAt: null,
      expiresAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .returning();

  if (!created) {
    return {
      ok: false,
      status: 500,
      code: "CREATE_FAILED",
      message: "Gagal membuat draft undangan.",
    };
  }

  return {
    ok: true,
    data: { invitation: toInvitationDto(created) },
  };
}

export async function getInvitationDetail(params: {
  db: Database;
  invitationId: string;
  user: AuthUser;
  baseUrl: string;
}): Promise<
  ServiceResult<{
    invitation: InvitationDto;
    mediaAssets: MediaAssetDto[];
    limits: PlanLimits;
  }>
> {
  const row = await findOwnedInvitation(
    params.db,
    params.invitationId,
    params.user,
  );
  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  const assets = await params.db
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.invitationId, row.id))
    .orderBy(desc(mediaAssets.createdAt));

  const limits = await getInvitationPlanLimits(params.db, row.planId);

  return {
    ok: true,
    data: {
      invitation: toInvitationDto(row),
      mediaAssets: assets.map((a) => toMediaAssetDto(a, params.baseUrl)),
      limits,
    },
  };
}

export async function updateInvitation(params: {
  db: Database;
  invitationId: string;
  user: AuthUser;
  input: z.infer<typeof UpdateInvitationInputSchema>;
  now?: Date;
}): Promise<ServiceResult<{ invitation: InvitationDto }>> {
  const existing = await findOwnedInvitation(
    params.db,
    params.invitationId,
    params.user,
  );
  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  if (existing.status === "archived") {
    return {
      ok: false,
      status: 409,
      code: "INVITATION_ARCHIVED",
      message: "Undangan yang sudah diarsipkan tidak dapat diubah.",
    };
  }

  let nextTemplateId = existing.templateId;
  if (params.input.templateId !== undefined) {
    if (!isValidTemplateId(params.input.templateId)) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_TEMPLATE",
        message: "Template yang dipilih tidak tersedia.",
      };
    }
    const [activeTpl] = await params.db
      .select({ id: templates.id })
      .from(templates)
      .where(
        and(eq(templates.id, params.input.templateId), eq(templates.isActive, 1)),
      )
      .limit(1);
    if (!activeTpl) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_TEMPLATE",
        message: "Template tidak aktif atau tidak ditemukan.",
      };
    }
    nextTemplateId = params.input.templateId;
  }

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
        message: `Slug "${candidateSlug}" sudah digunakan. Silakan pilih slug lain.`,
      };
    }
    nextSlug = candidateSlug;
  }

  let nextDataJson = existing.dataJson;
  if (params.input.data !== undefined) {
    const limits = await getInvitationPlanLimits(params.db, existing.planId);
    if (params.input.data.gallery.length > limits.maxPhotos) {
      return {
        ok: false,
        status: 400,
        code: "PHOTO_QUOTA_EXCEEDED",
        message: `Jumlah foto galeri melebihi batas paket (${limits.maxPhotos} foto).`,
      };
    }
    nextDataJson = JSON.stringify(params.input.data);
  }

  const nowIso = (params.now ?? new Date()).toISOString();
  const ownershipCondition =
    params.user.role === "admin"
      ? eq(invitations.id, existing.id)
      : and(
          eq(invitations.id, existing.id),
          eq(invitations.userId, params.user.id),
        );

  const [updated] = await params.db
    .update(invitations)
    .set({
      templateId: nextTemplateId,
      slug: nextSlug,
      dataJson: nextDataJson,
      updatedAt: nowIso,
    })
    .where(ownershipCondition)
    .returning();

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  return {
    ok: true,
    data: { invitation: toInvitationDto(updated) },
  };
}

export async function deleteInvitationDraft(params: {
  db: Database;
  bucket: R2Bucket;
  invitationId: string;
  user: AuthUser;
}): Promise<ServiceResult<{ deleted: true; id: string }>> {
  const existing = await findOwnedInvitation(
    params.db,
    params.invitationId,
    params.user,
  );
  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  if (existing.status !== "draft") {
    return {
      ok: false,
      status: 409,
      code: "CANNOT_DELETE_NON_DRAFT",
      message: "Hanya undangan berstatus draft yang dapat dihapus.",
    };
  }

  const assets = await params.db
    .select({ r2Key: mediaAssets.r2Key })
    .from(mediaAssets)
    .where(eq(mediaAssets.invitationId, existing.id));

  if (assets.length > 0) {
    await Promise.all(assets.map((a) => params.bucket.delete(a.r2Key)));
  }

  const ownershipCondition =
    params.user.role === "admin"
      ? eq(invitations.id, existing.id)
      : and(
          eq(invitations.id, existing.id),
          eq(invitations.userId, params.user.id),
        );

  await params.db.delete(invitations).where(ownershipCondition);

  return {
    ok: true,
    data: { deleted: true, id: existing.id },
  };
}

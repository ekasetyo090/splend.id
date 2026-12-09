import { and, count, desc, eq } from "drizzle-orm";
import {
  generateMediaR2Key,
  validateMediaBuffer,
} from "@/core/security/media";
import type { Database } from "@/db/client";
import { mediaAssets } from "@/db/schema";
import type { AuthUser, ServiceResult } from "@/services/auth/service";
import {
  findOwnedInvitation,
  getInvitationPlanLimits,
  toMediaAssetDto,
  type MediaAssetDto,
} from "@/services/dashboard/invitations.service";

export async function listInvitationMedia(params: {
  db: Database;
  invitationId: string;
  user: AuthUser;
  baseUrl: string;
}): Promise<ServiceResult<{ assets: MediaAssetDto[]; maxPhotos: number }>> {
  const invitation = await findOwnedInvitation(
    params.db,
    params.invitationId,
    params.user,
  );
  if (!invitation) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  const [rows, limits] = await Promise.all([
    params.db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.invitationId, invitation.id))
      .orderBy(desc(mediaAssets.createdAt)),
    getInvitationPlanLimits(params.db, invitation.planId),
  ]);

  return {
    ok: true,
    data: {
      assets: rows.map((row) => toMediaAssetDto(row, params.baseUrl)),
      maxPhotos: limits.maxPhotos,
    },
  };
}

export async function uploadInvitationMedia(params: {
  db: Database;
  bucket: R2Bucket;
  invitationId: string;
  user: AuthUser;
  file: File;
  baseUrl: string;
  now?: Date;
}): Promise<ServiceResult<{ asset: MediaAssetDto }>> {
  const invitation = await findOwnedInvitation(
    params.db,
    params.invitationId,
    params.user,
  );
  if (!invitation) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  const buffer = await params.file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const validation = validateMediaBuffer(bytes, params.file.type);

  if (!validation.ok) {
    return validation;
  }

  const limits = await getInvitationPlanLimits(params.db, invitation.planId);

  if (validation.data.assetType === "image") {
    const [countRow] = await params.db
      .select({ total: count() })
      .from(mediaAssets)
      .where(
        and(
          eq(mediaAssets.invitationId, invitation.id),
          eq(mediaAssets.assetType, "image"),
        ),
      );
    const currentImages = Number(countRow?.total ?? 0);
    if (currentImages >= limits.maxPhotos) {
      return {
        ok: false,
        status: 400,
        code: "PHOTO_QUOTA_EXCEEDED",
        message: `Kuota foto penuh (${currentImages}/${limits.maxPhotos}). Hapus foto lama atau upgrade paket.`,
      };
    }
  } else if (
    validation.data.assetType === "audio" &&
    invitation.planId !== null &&
    !limits.allowCustomMusic
  ) {
    return {
      ok: false,
      status: 403,
      code: "AUDIO_NOT_ALLOWED",
      message: "Paket aktif Anda tidak mendukung unggahan musik kustom.",
    };
  }

  const r2Key = generateMediaR2Key(invitation.id, validation.data.extension);
  const nowIso = (params.now ?? new Date()).toISOString();

  await params.bucket.put(r2Key, buffer, {
    httpMetadata: {
      contentType: validation.data.mimeType,
    },
  });

  try {
    const [inserted] = await params.db
      .insert(mediaAssets)
      .values({
        id: crypto.randomUUID(),
        invitationId: invitation.id,
        userId: params.user.id,
        r2Key,
        assetType: validation.data.assetType,
        mimeType: validation.data.mimeType,
        sizeBytes: validation.data.sizeBytes,
        createdAt: nowIso,
      })
      .returning();

    if (!inserted) {
      await params.bucket.delete(r2Key);
      return {
        ok: false,
        status: 500,
        code: "MEDIA_SAVE_FAILED",
        message: "Gagal mencatat metadata media.",
      };
    }

    return {
      ok: true,
      data: {
        asset: toMediaAssetDto(inserted, params.baseUrl),
      },
    };
  } catch {
    await params.bucket.delete(r2Key);
    return {
      ok: false,
      status: 500,
      code: "MEDIA_SAVE_FAILED",
      message: "Gagal menyimpan media ke database.",
    };
  }
}

export async function deleteInvitationMedia(params: {
  db: Database;
  bucket: R2Bucket;
  invitationId: string;
  assetId: string;
  user: AuthUser;
}): Promise<ServiceResult<{ deleted: true; assetId: string; r2Key: string }>> {
  const invitation = await findOwnedInvitation(
    params.db,
    params.invitationId,
    params.user,
  );
  if (!invitation) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  const assetCondition =
    params.user.role === "admin"
      ? and(
          eq(mediaAssets.id, params.assetId),
          eq(mediaAssets.invitationId, invitation.id),
        )
      : and(
          eq(mediaAssets.id, params.assetId),
          eq(mediaAssets.invitationId, invitation.id),
          eq(mediaAssets.userId, params.user.id),
        );

  const [asset] = await params.db
    .select()
    .from(mediaAssets)
    .where(assetCondition)
    .limit(1);

  if (!asset) {
    return {
      ok: false,
      status: 404,
      code: "MEDIA_NOT_FOUND",
      message: "Aset media tidak ditemukan.",
    };
  }

  await params.bucket.delete(asset.r2Key);
  await params.db.delete(mediaAssets).where(eq(mediaAssets.id, asset.id));

  return {
    ok: true,
    data: {
      deleted: true,
      assetId: asset.id,
      r2Key: asset.r2Key,
    },
  };
}

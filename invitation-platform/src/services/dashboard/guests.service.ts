import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  buildPersonalInvitationLink,
  buildWhatsAppShareUrl,
  normalizeIndonesianPhone,
} from "@/core/whatsapp/share";
import type { Database } from "@/db/client";
import { guests } from "@/db/schema";
import type { AuthUser, ServiceResult } from "@/services/auth/service";
import {
  findOwnedInvitation,
  toInvitationDto,
} from "@/services/dashboard/invitations.service";

export const GuestItemInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama tamu wajib diisi.")
    .max(100, "Nama tamu maksimal 100 karakter."),
  phone: z.string().trim().max(30).optional().nullable(),
  groupLabel: z.string().trim().max(50).optional().nullable(),
});

export const BulkCreateGuestsInputSchema = z.object({
  guests: z
    .array(GuestItemInputSchema)
    .min(1, "Minimal 1 tamu harus ditambahkan.")
    .max(200, "Maksimal 200 tamu per batch."),
});

export const UpdateGuestInputSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  groupLabel: z.string().trim().max(50).optional().nullable(),
  isSent: z.boolean().optional(),
});

export interface GuestDto {
  id: string;
  invitationId: string;
  name: string;
  phone: string | null;
  groupLabel: string | null;
  isSent: boolean;
  createdAt: string;
  personalLink: string;
  whatsappShareUrl: string;
}

function toGuestDto(
  row: typeof guests.$inferSelect,
  baseUrl: string,
  slug: string,
  messageTemplate: string,
): GuestDto {
  return {
    id: row.id,
    invitationId: row.invitationId,
    name: row.name,
    phone: row.phone,
    groupLabel: row.groupLabel,
    isSent: row.isSent === 1,
    createdAt: row.createdAt,
    personalLink: buildPersonalInvitationLink(baseUrl, slug, row.name),
    whatsappShareUrl: buildWhatsAppShareUrl({
      baseUrl,
      slug,
      guestName: row.name,
      phone: row.phone,
      messageTemplate,
    }),
  };
}

function normalizeOptionalPhone(
  rawPhone: string | null | undefined,
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (!rawPhone || !rawPhone.trim()) {
    return { ok: true, value: null };
  }
  const normalized = normalizeIndonesianPhone(rawPhone);
  if (!normalized) {
    return {
      ok: false,
      message: `Nomor WhatsApp "${rawPhone}" tidak valid. Gunakan format 08... atau 628...`,
    };
  }
  return { ok: true, value: normalized };
}

export async function listInvitationGuests(params: {
  db: Database;
  invitationId: string;
  user: AuthUser;
  baseUrl: string;
}): Promise<ServiceResult<{ guests: GuestDto[]; slug: string }>> {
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

  const dto = toInvitationDto(invitation);
  const rows = await params.db
    .select()
    .from(guests)
    .where(eq(guests.invitationId, invitation.id))
    .orderBy(desc(guests.createdAt));

  return {
    ok: true,
    data: {
      slug: invitation.slug,
      guests: rows.map((row) =>
        toGuestDto(
          row,
          params.baseUrl,
          invitation.slug,
          dto.data.settings.whatsappMessageTemplate,
        ),
      ),
    },
  };
}

export async function createInvitationGuests(params: {
  db: Database;
  invitationId: string;
  user: AuthUser;
  items: Array<z.infer<typeof GuestItemInputSchema>>;
  baseUrl: string;
  now?: Date;
}): Promise<ServiceResult<{ guests: GuestDto[] }>> {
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

  const dto = toInvitationDto(invitation);
  const nowIso = (params.now ?? new Date()).toISOString();
  const rowsToInsert: Array<typeof guests.$inferInsert> = [];

  for (const item of params.items) {
    const phoneCheck = normalizeOptionalPhone(item.phone);
    if (!phoneCheck.ok) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_PHONE",
        message: phoneCheck.message,
      };
    }

    rowsToInsert.push({
      id: crypto.randomUUID(),
      invitationId: invitation.id,
      name: item.name.trim(),
      phone: phoneCheck.value,
      groupLabel: item.groupLabel?.trim() || null,
      isSent: 0,
      createdAt: nowIso,
    });
  }

  const inserted = await params.db
    .insert(guests)
    .values(rowsToInsert)
    .returning();

  return {
    ok: true,
    data: {
      guests: inserted.map((row) =>
        toGuestDto(
          row,
          params.baseUrl,
          invitation.slug,
          dto.data.settings.whatsappMessageTemplate,
        ),
      ),
    },
  };
}

export async function updateInvitationGuest(params: {
  db: Database;
  invitationId: string;
  guestId: string;
  user: AuthUser;
  input: z.infer<typeof UpdateGuestInputSchema>;
  baseUrl: string;
}): Promise<ServiceResult<{ guest: GuestDto }>> {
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

  const [existing] = await params.db
    .select()
    .from(guests)
    .where(
      and(
        eq(guests.id, params.guestId),
        eq(guests.invitationId, invitation.id),
      ),
    )
    .limit(1);

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "GUEST_NOT_FOUND",
      message: "Data tamu tidak ditemukan.",
    };
  }

  let nextPhone = existing.phone;
  if (params.input.phone !== undefined) {
    const phoneCheck = normalizeOptionalPhone(params.input.phone);
    if (!phoneCheck.ok) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_PHONE",
        message: phoneCheck.message,
      };
    }
    nextPhone = phoneCheck.value;
  }

  const [updated] = await params.db
    .update(guests)
    .set({
      name: params.input.name ?? existing.name,
      phone: nextPhone,
      groupLabel:
        params.input.groupLabel !== undefined
          ? params.input.groupLabel?.trim() || null
          : existing.groupLabel,
      isSent:
        params.input.isSent !== undefined
          ? params.input.isSent
            ? 1
            : 0
          : existing.isSent,
    })
    .where(
      and(
        eq(guests.id, params.guestId),
        eq(guests.invitationId, invitation.id),
      ),
    )
    .returning();

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "GUEST_NOT_FOUND",
      message: "Data tamu tidak ditemukan.",
    };
  }

  const dto = toInvitationDto(invitation);
  return {
    ok: true,
    data: {
      guest: toGuestDto(
        updated,
        params.baseUrl,
        invitation.slug,
        dto.data.settings.whatsappMessageTemplate,
      ),
    },
  };
}

export async function deleteInvitationGuest(params: {
  db: Database;
  invitationId: string;
  guestId: string;
  user: AuthUser;
}): Promise<ServiceResult<{ deleted: true; id: string }>> {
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

  const deleted = await params.db
    .delete(guests)
    .where(
      and(
        eq(guests.id, params.guestId),
        eq(guests.invitationId, invitation.id),
      ),
    )
    .returning({ id: guests.id });

  if (deleted.length === 0) {
    return {
      ok: false,
      status: 404,
      code: "GUEST_NOT_FOUND",
      message: "Data tamu tidak ditemukan.",
    };
  }

  return {
    ok: true,
    data: { deleted: true, id: params.guestId },
  };
}

import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { InvitationDataSchema } from "@/core/schemas/invitation";
import type { Database } from "@/db/client";
import { invitations, rsvps } from "@/db/schema";
import type { AuthUser, ServiceResult } from "@/services/auth/service";
import { findOwnedInvitation } from "@/services/dashboard/invitations.service";
import type { TurnstileVerifier } from "@/services/turnstile/types";

export const PublicRsvpInputSchema = z.object({
  guestName: z
    .string()
    .trim()
    .min(1, "Nama lengkap wajib diisi.")
    .max(100, "Nama maksimal 100 karakter."),
  attendance: z.enum(["hadir", "tidak_hadir", "ragu"]),
  guestCount: z.coerce.number().int().min(1).max(10).default(1),
  message: z
    .string()
    .trim()
    .max(500, "Ucapan maksimal 500 karakter.")
    .default(""),
  turnstileToken: z
    .string()
    .min(1, "Verifikasi keamanan wajib diisi.")
    .max(2048),
});

export interface PublicRsvpDto {
  id: string;
  guestName: string;
  attendance: "hadir" | "tidak_hadir" | "ragu";
  guestCount: number;
  message: string;
  createdAt: string;
}

export interface DashboardRsvpDto extends PublicRsvpDto {
  invitationId: string;
  isHidden: boolean;
}

export interface RsvpSummary {
  total: number;
  hadir: number;
  tidakHadir: number;
  ragu: number;
  totalGuestsAttending: number;
  hiddenCount: number;
}

function summarizeRsvps(rows: Array<typeof rsvps.$inferSelect>): RsvpSummary {
  let hadir = 0;
  let tidakHadir = 0;
  let ragu = 0;
  let totalGuestsAttending = 0;
  let hiddenCount = 0;

  for (const row of rows) {
    if (row.isHidden === 1) {
      hiddenCount += 1;
    }
    if (row.attendance === "hadir") {
      hadir += 1;
      totalGuestsAttending += row.guestCount;
    } else if (row.attendance === "tidak_hadir") {
      tidakHadir += 1;
    } else {
      ragu += 1;
    }
  }

  return {
    total: rows.length,
    hadir,
    tidakHadir,
    ragu,
    totalGuestsAttending,
    hiddenCount,
  };
}

function isInvitationExpired(
  row: typeof invitations.$inferSelect,
  now: Date,
): boolean {
  if (row.status === "expired") {
    return true;
  }
  if (row.expiresAt !== null) {
    const expMs = Date.parse(row.expiresAt);
    if (!Number.isNaN(expMs) && expMs < now.getTime()) {
      return true;
    }
  }
  return false;
}

export async function listPublicInvitationRsvps(params: {
  db: Database;
  slug: string;
}): Promise<
  ServiceResult<{
    rsvps: PublicRsvpDto[];
    summary: Omit<RsvpSummary, "hiddenCount">;
  }>
> {
  const [invitation] = await params.db
    .select()
    .from(invitations)
    .where(eq(invitations.slug, params.slug))
    .limit(1);

  if (
    !invitation ||
    invitation.status === "draft" ||
    invitation.status === "archived"
  ) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  const rows = await params.db
    .select()
    .from(rsvps)
    .where(and(eq(rsvps.invitationId, invitation.id), eq(rsvps.isHidden, 0)))
    .orderBy(desc(rsvps.createdAt))
    .limit(100);

  const summary = summarizeRsvps(rows);
  return {
    ok: true,
    data: {
      rsvps: rows.map((r) => ({
        id: r.id,
        guestName: r.guestName,
        attendance: r.attendance,
        guestCount: r.guestCount,
        message: r.message,
        createdAt: r.createdAt,
      })),
      summary: {
        total: summary.total,
        hadir: summary.hadir,
        tidakHadir: summary.tidakHadir,
        ragu: summary.ragu,
        totalGuestsAttending: summary.totalGuestsAttending,
      },
    },
  };
}

export async function submitPublicRsvp(params: {
  db: Database;
  turnstileVerifier: TurnstileVerifier;
  slug: string;
  input: z.infer<typeof PublicRsvpInputSchema>;
  remoteIp?: string | null;
  now?: Date;
}): Promise<ServiceResult<{ rsvp: PublicRsvpDto }>> {
  const now = params.now ?? new Date();
  const [invitation] = await params.db
    .select()
    .from(invitations)
    .where(eq(invitations.slug, params.slug))
    .limit(1);

  if (
    !invitation ||
    invitation.status === "draft" ||
    invitation.status === "archived"
  ) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  if (isInvitationExpired(invitation, now)) {
    return {
      ok: false,
      status: 410,
      code: "INVITATION_EXPIRED",
      message: "Masa aktif undangan telah berakhir. RSVP ditutup.",
    };
  }

  try {
    const parsedData = InvitationDataSchema.safeParse(
      JSON.parse(invitation.dataJson),
    );
    if (parsedData.success && !parsedData.data.settings.rsvpEnabled) {
      return {
        ok: false,
        status: 403,
        code: "RSVP_DISABLED",
        message: "Form RSVP dinonaktifkan oleh pemilik undangan.",
      };
    }
  } catch {
    // Allow fallback if dataJson check fails
  }

  const turnstile = await params.turnstileVerifier.verify({
    token: params.input.turnstileToken,
    remoteIp: params.remoteIp,
  });

  if (!turnstile.success) {
    return {
      ok: false,
      status: 403,
      code: "TURNSTILE_FAILED",
      message: "Verifikasi anti-bot gagal. Silakan coba lagi.",
    };
  }

  const nowIso = now.toISOString();
  const [created] = await params.db
    .insert(rsvps)
    .values({
      id: crypto.randomUUID(),
      invitationId: invitation.id,
      guestName: params.input.guestName.trim(),
      attendance: params.input.attendance,
      guestCount: params.input.guestCount,
      message: params.input.message.trim(),
      isHidden: 0,
      createdAt: nowIso,
    })
    .returning();

  if (!created) {
    return {
      ok: false,
      status: 500,
      code: "RSVP_SAVE_FAILED",
      message: "Gagal menyimpan RSVP.",
    };
  }

  return {
    ok: true,
    data: {
      rsvp: {
        id: created.id,
        guestName: created.guestName,
        attendance: created.attendance,
        guestCount: created.guestCount,
        message: created.message,
        createdAt: created.createdAt,
      },
    },
  };
}

export async function listDashboardRsvps(params: {
  db: Database;
  invitationId: string;
  user: AuthUser;
}): Promise<
  ServiceResult<{
    slug: string;
    rsvps: DashboardRsvpDto[];
    summary: RsvpSummary;
  }>
> {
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

  const rows = await params.db
    .select()
    .from(rsvps)
    .where(eq(rsvps.invitationId, invitation.id))
    .orderBy(desc(rsvps.createdAt));

  return {
    ok: true,
    data: {
      slug: invitation.slug,
      rsvps: rows.map((r) => ({
        id: r.id,
        invitationId: r.invitationId,
        guestName: r.guestName,
        attendance: r.attendance,
        guestCount: r.guestCount,
        message: r.message,
        isHidden: r.isHidden === 1,
        createdAt: r.createdAt,
      })),
      summary: summarizeRsvps(rows),
    },
  };
}

export async function moderateDashboardRsvp(params: {
  db: Database;
  invitationId: string;
  rsvpId: string;
  user: AuthUser;
  isHidden: boolean;
}): Promise<ServiceResult<{ rsvp: DashboardRsvpDto }>> {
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

  const [updated] = await params.db
    .update(rsvps)
    .set({ isHidden: params.isHidden ? 1 : 0 })
    .where(
      and(eq(rsvps.id, params.rsvpId), eq(rsvps.invitationId, invitation.id)),
    )
    .returning();

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "RSVP_NOT_FOUND",
      message: "Data RSVP tidak ditemukan.",
    };
  }

  return {
    ok: true,
    data: {
      rsvp: {
        id: updated.id,
        invitationId: updated.invitationId,
        guestName: updated.guestName,
        attendance: updated.attendance,
        guestCount: updated.guestCount,
        message: updated.message,
        isHidden: updated.isHidden === 1,
        createdAt: updated.createdAt,
      },
    },
  };
}

function escapeCsvCell(rawValue: string | number): string {
  const str = String(rawValue);
  // Mitigate CSV formula injection in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildRsvpCsv(items: DashboardRsvpDto[]): string {
  const header = [
    "Nama Tamu",
    "Kehadiran",
    "Jumlah Tamu",
    "Ucapan",
    "Status Moderasi",
    "Waktu Kirim",
  ]
    .map(escapeCsvCell)
    .join(",");

  const rows = items.map((item) =>
    [
      item.guestName,
      item.attendance,
      item.guestCount,
      item.message,
      item.isHidden ? "Disembunyikan" : "Ditampilkan",
      item.createdAt,
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  return `\uFEFF${[header, ...rows].join("\r\n")}`;
}

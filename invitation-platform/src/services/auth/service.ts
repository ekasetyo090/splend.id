import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  generateOtpCode,
  generateSecureToken,
  sha256Hex,
  timingSafeEqualStrings,
} from "@/core/security/crypto";
import type { Database } from "@/db/client";
import { authOtps, sessions, users } from "@/db/schema";
import { buildOtpEmail } from "@/services/email/templates";
import type { EmailProvider } from "@/services/email/types";
import type { TurnstileVerifier } from "@/services/turnstile/types";
import { SESSION_TTL_SECONDS } from "./cookies";

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_OTP_ATTEMPTS = 5;

export const RequestOtpInputSchema = z.object({
  email: z.email("Format email tidak valid.").max(254),
  turnstileToken: z.string().min(1, "Verifikasi keamanan wajib diisi.").max(2048),
});

export const VerifyOtpInputSchema = z.object({
  email: z.email("Format email tidak valid.").max(254),
  code: z.string().regex(/^\d{6}$/, "Kode OTP harus berupa 6 digit angka."),
  name: z.string().trim().min(1).max(100).optional(),
});

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "client" | "admin";
  authProvider: "email_otp" | "google";
}

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };

export async function requestOtp(params: {
  db: Database;
  emailProvider: EmailProvider;
  turnstileVerifier: TurnstileVerifier;
  email: string;
  turnstileToken: string;
  remoteIp?: string | null;
  now?: Date;
}): Promise<ServiceResult<{ sent: true; expiresInSeconds: number }>> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();

  const turnstile = await params.turnstileVerifier.verify({
    token: params.turnstileToken,
    remoteIp: params.remoteIp,
  });

  if (!turnstile.success) {
    return {
      ok: false,
      status: 403,
      code: "TURNSTILE_FAILED",
      message: "Verifikasi anti-bot gagal. Silakan muat ulang dan coba lagi.",
    };
  }

  const otpCode = generateOtpCode();
  const codeHash = await sha256Hex(`${normalizedEmail}:${otpCode}`);
  const expiresAtIso = new Date(now.getTime() + OTP_TTL_MS).toISOString();

  // Invalidate previous unconsumed OTPs for this email so only the latest code is active
  await params.db
    .update(authOtps)
    .set({ consumedAt: nowIso })
    .where(and(eq(authOtps.email, normalizedEmail), isNull(authOtps.consumedAt)));

  await params.db.insert(authOtps).values({
    id: crypto.randomUUID(),
    email: normalizedEmail,
    codeHash,
    attempts: 0,
    expiresAt: expiresAtIso,
    consumedAt: null,
    createdAt: nowIso,
  });

  await params.emailProvider.send(buildOtpEmail(normalizedEmail, otpCode));

  return {
    ok: true,
    data: {
      sent: true,
      expiresInSeconds: OTP_TTL_MS / 1000,
    },
  };
}

export async function verifyOtp(params: {
  db: Database;
  email: string;
  code: string;
  name?: string;
  now?: Date;
}): Promise<
  ServiceResult<{ user: AuthUser; sessionToken: string; expiresAt: string }>
> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();

  const [latestOtp] = await params.db
    .select()
    .from(authOtps)
    .where(and(eq(authOtps.email, normalizedEmail), isNull(authOtps.consumedAt)))
    .orderBy(desc(authOtps.createdAt))
    .limit(1);

  if (!latestOtp) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OTP",
      message: "Kode OTP tidak ditemukan atau sudah digunakan.",
    };
  }

  if (new Date(latestOtp.expiresAt).getTime() <= now.getTime()) {
    return {
      ok: false,
      status: 400,
      code: "OTP_EXPIRED",
      message: "Kode OTP sudah kadaluarsa. Silakan minta kode baru.",
    };
  }

  if (latestOtp.attempts >= MAX_OTP_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      code: "TOO_MANY_ATTEMPTS",
      message: "Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.",
    };
  }

  const candidateHash = await sha256Hex(`${normalizedEmail}:${params.code}`);
  const isMatch = await timingSafeEqualStrings(candidateHash, latestOtp.codeHash);

  if (!isMatch) {
    const nextAttempts = latestOtp.attempts + 1;
    await params.db
      .update(authOtps)
      .set({ attempts: nextAttempts })
      .where(eq(authOtps.id, latestOtp.id));

    return {
      ok: false,
      status: 400,
      code: "INVALID_OTP",
      message: "Kode OTP tidak sesuai.",
    };
  }

  // Atomically consume OTP
  const consumed = await params.db
    .update(authOtps)
    .set({ consumedAt: nowIso })
    .where(and(eq(authOtps.id, latestOtp.id), isNull(authOtps.consumedAt)))
    .returning({ id: authOtps.id });

  if (consumed.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OTP",
      message: "Kode OTP sudah digunakan.",
    };
  }

  let [user] = await params.db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!user) {
    const defaultName =
      params.name?.trim() || normalizedEmail.split("@")[0] || "Pengguna";
    const [created] = await params.db
      .insert(users)
      .values({
        id: crypto.randomUUID(),
        email: normalizedEmail,
        name: defaultName,
        role: "client",
        authProvider: "email_otp",
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();
    user = created;
  }

  if (!user) {
    return {
      ok: false,
      status: 500,
      code: "USER_CREATION_FAILED",
      message: "Gagal membuat akun pengguna.",
    };
  }

  const sessionToken = generateSecureToken(32);
  const tokenHash = await sha256Hex(sessionToken);
  const sessionExpiresAt = new Date(
    now.getTime() + SESSION_TTL_SECONDS * 1000,
  ).toISOString();

  await params.db.insert(sessions).values({
    id: crypto.randomUUID(),
    userId: user.id,
    tokenHash,
    expiresAt: sessionExpiresAt,
    createdAt: nowIso,
  });

  return {
    ok: true,
    data: {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        authProvider: user.authProvider,
      },
      sessionToken,
      expiresAt: sessionExpiresAt,
    },
  };
}

export async function getSessionUser(params: {
  db: Database;
  sessionToken: string | null | undefined;
  now?: Date;
}): Promise<AuthUser | null> {
  if (!params.sessionToken) {
    return null;
  }

  const now = params.now ?? new Date();
  const tokenHash = await sha256Hex(params.sessionToken);

  const [row] = await params.db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      user: {
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        authProvider: users.authProvider,
      },
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);

  if (!row) {
    return null;
  }

  if (new Date(row.expiresAt).getTime() <= now.getTime()) {
    await params.db.delete(sessions).where(eq(sessions.id, row.sessionId));
    return null;
  }

  return row.user;
}

export async function logoutSession(params: {
  db: Database;
  sessionToken: string | null | undefined;
}): Promise<void> {
  if (!params.sessionToken) {
    return;
  }

  const tokenHash = await sha256Hex(params.sessionToken);
  await params.db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

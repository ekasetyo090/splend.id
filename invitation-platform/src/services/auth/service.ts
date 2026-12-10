import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  generateOtpCode,
  generateSecureToken,
  hashPassword,
  sha256Hex,
  timingSafeEqualStrings,
  verifyPassword,
} from "@/core/security/crypto";
import type { Database } from "@/db/client";
import {
  passwordResetTokens,
  pendingRegistrations,
  sessions,
  users,
} from "@/db/schema";
import {
  buildPasswordResetEmail,
  buildRegistrationOtpEmail,
} from "@/services/email/templates";
import type { EmailProvider } from "@/services/email/types";
import type { TurnstileVerifier } from "@/services/turnstile/types";
import { SESSION_TTL_SECONDS } from "./cookies";
import type { GoogleUserProfile } from "./google.provider";

export const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const REGISTRATION_OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_REGISTRATION_OTP_ATTEMPTS = 5;

export const RegisterInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama lengkap wajib diisi.")
    .max(100, "Nama lengkap maksimal 100 karakter."),
  email: z.email("Format email tidak valid.").max(254),
  password: z
    .string()
    .min(8, "Password minimal 8 karakter.")
    .max(128, "Password maksimal 128 karakter."),
  turnstileToken: z.string().min(1, "Verifikasi keamanan wajib diisi.").max(2048),
});

export const VerifyRegistrationSchema = z.object({
  email: z.email("Format email tidak valid.").max(254),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Kode OTP wajib terdiri dari 6 digit angka."),
});

export const LoginInputSchema = z.object({
  email: z.email("Format email tidak valid.").max(254),
  password: z
    .string()
    .min(1, "Password wajib diisi.")
    .max(128, "Password maksimal 128 karakter."),
  turnstileToken: z.string().min(1, "Verifikasi keamanan wajib diisi.").max(2048),
});

export const ForgotPasswordInputSchema = z.object({
  email: z.email("Format email tidak valid.").max(254),
  turnstileToken: z.string().min(1, "Verifikasi keamanan wajib diisi.").max(2048),
});

export const ResetPasswordInputSchema = z.object({
  token: z
    .string()
    .trim()
    .min(16, "Token reset password tidak valid.")
    .max(256, "Token reset password tidak valid."),
  newPassword: z
    .string()
    .min(8, "Password baru minimal 8 karakter.")
    .max(128, "Password baru maksimal 128 karakter."),
});

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "client" | "admin";
  authProvider: "email_password" | "google";
}

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };

export interface AuthSessionResult {
  user: AuthUser;
  sessionToken: string;
  expiresAt: string;
}

export interface PendingRegistrationResult {
  verificationRequired: true;
  email: string;
  expiresInSeconds: number;
}

function toAuthUser(user: typeof users.$inferSelect): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    authProvider: user.authProvider,
  };
}

async function createSessionForUser(params: {
  db: Database;
  user: typeof users.$inferSelect;
  now: Date;
}): Promise<AuthSessionResult> {
  const sessionToken = generateSecureToken(32);
  const tokenHash = await sha256Hex(sessionToken);
  const expiresAt = new Date(
    params.now.getTime() + SESSION_TTL_SECONDS * 1000,
  ).toISOString();

  await params.db.insert(sessions).values({
    id: crypto.randomUUID(),
    userId: params.user.id,
    tokenHash,
    expiresAt,
    createdAt: params.now.toISOString(),
  });

  return {
    user: toAuthUser(params.user),
    sessionToken,
    expiresAt,
  };
}

async function verifyTurnstileOrError(params: {
  turnstileVerifier: TurnstileVerifier;
  token: string;
  remoteIp?: string | null;
}): Promise<ServiceResult<true>> {
  const turnstile = await params.turnstileVerifier.verify({
    token: params.token,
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

  return { ok: true, data: true };
}

export async function registerWithPassword(params: {
  db: Database;
  emailProvider: EmailProvider;
  turnstileVerifier: TurnstileVerifier;
  name: string;
  email: string;
  password: string;
  turnstileToken: string;
  remoteIp?: string | null;
  now?: Date;
}): Promise<ServiceResult<PendingRegistrationResult>> {
  const turnstileCheck = await verifyTurnstileOrError({
    turnstileVerifier: params.turnstileVerifier,
    token: params.turnstileToken,
    remoteIp: params.remoteIp,
  });
  if (!turnstileCheck.ok) {
    return turnstileCheck;
  }

  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim();

  const [existing] = await params.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing) {
    return {
      ok: false,
      status: 409,
      code: "EMAIL_ALREADY_EXISTS",
      message: "Email sudah terdaftar. Silakan masuk atau gunakan menu Lupa Password.",
    };
  }

  const passwordHash = await hashPassword(params.password);
  const otpCode = generateOtpCode();
  const otpCodeHash = await sha256Hex(`${normalizedEmail}:${otpCode}`);
  const expiresAtIso = new Date(
    now.getTime() + REGISTRATION_OTP_TTL_MS,
  ).toISOString();

  await params.db
    .insert(pendingRegistrations)
    .values({
      id: crypto.randomUUID(),
      email: normalizedEmail,
      name: cleanName,
      passwordHash,
      otpCodeHash,
      attempts: 0,
      expiresAt: expiresAtIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: pendingRegistrations.email,
      set: {
        name: cleanName,
        passwordHash,
        otpCodeHash,
        attempts: 0,
        expiresAt: expiresAtIso,
        updatedAt: nowIso,
      },
    });

  await params.emailProvider.send(
    buildRegistrationOtpEmail({
      to: normalizedEmail,
      userName: cleanName,
      otpCode,
      expiresInMinutes: 10,
    }),
  );

  return {
    ok: true,
    data: {
      verificationRequired: true,
      email: normalizedEmail,
      expiresInSeconds: Math.floor(REGISTRATION_OTP_TTL_MS / 1000),
    },
  };
}

export async function verifyRegistrationOtp(params: {
  db: Database;
  email: string;
  code: string;
  now?: Date;
}): Promise<ServiceResult<AuthSessionResult>> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanCode = params.code.trim();

  const [pending] = await params.db
    .select()
    .from(pendingRegistrations)
    .where(eq(pendingRegistrations.email, normalizedEmail))
    .limit(1);

  if (!pending) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OTP",
      message: "Kode OTP tidak valid atau pendaftaran tidak ditemukan.",
    };
  }

  if (new Date(pending.expiresAt).getTime() <= now.getTime()) {
    return {
      ok: false,
      status: 400,
      code: "OTP_EXPIRED",
      message: "Kode OTP sudah kadaluarsa. Silakan kirim ulang kode baru.",
    };
  }

  if (pending.attempts >= MAX_REGISTRATION_OTP_ATTEMPTS) {
    return {
      ok: false,
      status: 429,
      code: "TOO_MANY_ATTEMPTS",
      message:
        "Terlalu banyak percobaan kode OTP yang salah. Silakan kirim ulang kode baru.",
    };
  }

  const providedHash = await sha256Hex(`${normalizedEmail}:${cleanCode}`);
  const isMatch = await timingSafeEqualStrings(
    providedHash,
    pending.otpCodeHash,
  );

  if (!isMatch) {
    await params.db
      .update(pendingRegistrations)
      .set({
        attempts: pending.attempts + 1,
        updatedAt: nowIso,
      })
      .where(eq(pendingRegistrations.id, pending.id));

    return {
      ok: false,
      status: 400,
      code: "INVALID_OTP",
      message: "Kode OTP tidak sesuai. Silakan periksa kembali email Anda.",
    };
  }

  // Re-check users table to handle race condition (e.g., concurrent Google OAuth login)
  const [existingUser] = await params.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existingUser) {
    await params.db
      .delete(pendingRegistrations)
      .where(eq(pendingRegistrations.id, pending.id));
    return {
      ok: false,
      status: 409,
      code: "EMAIL_ALREADY_EXISTS",
      message: "Email sudah terdaftar. Silakan masuk atau gunakan menu Lupa Password.",
    };
  }

  let createdUser: typeof users.$inferSelect | undefined;
  try {
    const [inserted] = await params.db
      .insert(users)
      .values({
        id: crypto.randomUUID(),
        email: normalizedEmail,
        name: pending.name,
        role: "client", // Always hardcode client role; never trust user-supplied role
        authProvider: "email_password",
        passwordHash: pending.passwordHash,
        googleSub: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();
    createdUser = inserted;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.toLowerCase().includes("unique")) {
      await params.db
        .delete(pendingRegistrations)
        .where(eq(pendingRegistrations.id, pending.id));
      return {
        ok: false,
        status: 409,
        code: "EMAIL_ALREADY_EXISTS",
        message:
          "Email sudah terdaftar. Silakan masuk atau gunakan menu Lupa Password.",
      };
    }
    throw err;
  }

  if (!createdUser) {
    return {
      ok: false,
      status: 500,
      code: "USER_CREATION_FAILED",
      message: "Gagal membuat akun pengguna.",
    };
  }

  await params.db
    .delete(pendingRegistrations)
    .where(eq(pendingRegistrations.id, pending.id));

  const session = await createSessionForUser({
    db: params.db,
    user: createdUser,
    now,
  });

  return { ok: true, data: session };
}

export async function loginWithPassword(params: {
  db: Database;
  turnstileVerifier: TurnstileVerifier;
  email: string;
  password: string;
  turnstileToken: string;
  remoteIp?: string | null;
  now?: Date;
}): Promise<ServiceResult<AuthSessionResult>> {
  const turnstileCheck = await verifyTurnstileOrError({
    turnstileVerifier: params.turnstileVerifier,
    token: params.turnstileToken,
    remoteIp: params.remoteIp,
  });
  if (!turnstileCheck.ok) {
    return turnstileCheck;
  }

  const now = params.now ?? new Date();
  const normalizedEmail = params.email.trim().toLowerCase();

  const [user] = await params.db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!user) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Email atau password salah.",
    };
  }

  if (user.passwordHash === null) {
    return {
      ok: false,
      status: 401,
      code: "PASSWORD_NOT_SET",
      message:
        "Akun ini terdaftar menggunakan Google. Silakan masuk via Google atau atur password lewat Lupa Password.",
    };
  }

  const isPasswordValid = await verifyPassword(params.password, user.passwordHash);
  if (!isPasswordValid) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Email atau password salah.",
    };
  }

  const session = await createSessionForUser({
    db: params.db,
    user,
    now,
  });

  return { ok: true, data: session };
}

export async function requestPasswordReset(params: {
  db: Database;
  emailProvider: EmailProvider;
  turnstileVerifier: TurnstileVerifier;
  appBaseUrl: string;
  email: string;
  turnstileToken: string;
  remoteIp?: string | null;
  now?: Date;
}): Promise<ServiceResult<{ sent: true; message: string }>> {
  const turnstileCheck = await verifyTurnstileOrError({
    turnstileVerifier: params.turnstileVerifier,
    token: params.turnstileToken,
    remoteIp: params.remoteIp,
  });
  if (!turnstileCheck.ok) {
    return turnstileCheck;
  }

  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();

  const [user] = await params.db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (user) {
    // Invalidate any previous active reset tokens for this user
    await params.db
      .update(passwordResetTokens)
      .set({ consumedAt: nowIso })
      .where(
        and(
          eq(passwordResetTokens.userId, user.id),
          isNull(passwordResetTokens.consumedAt),
        ),
      );

    const rawToken = generateSecureToken(32);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAtIso = new Date(
      now.getTime() + PASSWORD_RESET_TTL_MS,
    ).toISOString();

    await params.db.insert(passwordResetTokens).values({
      id: crypto.randomUUID(),
      userId: user.id,
      tokenHash,
      expiresAt: expiresAtIso,
      consumedAt: null,
      createdAt: nowIso,
    });

    const baseUrl = params.appBaseUrl.replace(/\/+$/, "");
    const resetUrl = `${baseUrl}/login?resetToken=${encodeURIComponent(rawToken)}`;

    await params.emailProvider.send(
      buildPasswordResetEmail({
        to: user.email,
        userName: user.name,
        resetUrl,
        expiresInMinutes: 15,
      }),
    );
  }

  // Generic 200 OK regardless of whether the email exists (anti-user-enumeration)
  return {
    ok: true,
    data: {
      sent: true,
      message:
        "Jika email terdaftar, tautan untuk mengatur ulang password telah dikirim.",
    },
  };
}

export async function resetPasswordWithToken(params: {
  db: Database;
  token: string;
  newPassword: string;
  now?: Date;
}): Promise<ServiceResult<{ reset: true }>> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const tokenHash = await sha256Hex(params.token.trim());

  const [tokenRow] = await params.db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1);

  if (!tokenRow || tokenRow.consumedAt !== null) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_RESET_TOKEN",
      message: "Tautan reset password tidak valid atau sudah digunakan.",
    };
  }

  if (new Date(tokenRow.expiresAt).getTime() <= now.getTime()) {
    return {
      ok: false,
      status: 400,
      code: "RESET_TOKEN_EXPIRED",
      message: "Tautan reset password sudah kadaluarsa. Silakan minta tautan baru.",
    };
  }

  // Atomically consume reset token
  const consumed = await params.db
    .update(passwordResetTokens)
    .set({ consumedAt: nowIso })
    .where(
      and(
        eq(passwordResetTokens.id, tokenRow.id),
        isNull(passwordResetTokens.consumedAt),
      ),
    )
    .returning({ id: passwordResetTokens.id });

  if (consumed.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_RESET_TOKEN",
      message: "Tautan reset password sudah digunakan.",
    };
  }

  const newPasswordHash = await hashPassword(params.newPassword);

  await params.db
    .update(users)
    .set({
      passwordHash: newPasswordHash,
      updatedAt: nowIso,
    })
    .where(eq(users.id, tokenRow.userId));

  // Revoke all existing sessions for this user after password reset
  await params.db.delete(sessions).where(eq(sessions.userId, tokenRow.userId));

  return {
    ok: true,
    data: { reset: true },
  };
}

export async function completeGoogleLogin(params: {
  db: Database;
  profile: GoogleUserProfile;
  now?: Date;
}): Promise<ServiceResult<AuthSessionResult>> {
  if (!params.profile.emailVerified) {
    return {
      ok: false,
      status: 403,
      code: "GOOGLE_EMAIL_UNVERIFIED",
      message: "Email Google Anda belum terverifikasi.",
    };
  }

  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const normalizedEmail = params.profile.email.trim().toLowerCase();

  let [user] = await params.db
    .select()
    .from(users)
    .where(eq(users.googleSub, params.profile.sub))
    .limit(1);

  if (!user) {
    const [existingByEmail] = await params.db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail) {
      if (
        existingByEmail.googleSub &&
        existingByEmail.googleSub !== params.profile.sub
      ) {
        return {
          ok: false,
          status: 409,
          code: "GOOGLE_ACCOUNT_CONFLICT",
          message: "Email ini sudah tertaut ke akun Google lain.",
        };
      }

      // Safe account linking: attach googleSub without overwriting role or passwordHash
      const [updated] = await params.db
        .update(users)
        .set({
          googleSub: params.profile.sub,
          updatedAt: nowIso,
        })
        .where(eq(users.id, existingByEmail.id))
        .returning();
      user = updated ?? existingByEmail;
    } else {
      const displayName =
        params.profile.name.trim().slice(0, 100) ||
        normalizedEmail.split("@")[0] ||
        "Pengguna";

      const [created] = await params.db
        .insert(users)
        .values({
          id: crypto.randomUUID(),
          email: normalizedEmail,
          name: displayName,
          role: "client", // Always hardcode client role; never allow privilege escalation
          authProvider: "google",
          passwordHash: null,
          googleSub: params.profile.sub,
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .returning();
      user = created;
    }
  }

  if (!user) {
    return {
      ok: false,
      status: 500,
      code: "USER_CREATION_FAILED",
      message: "Gagal memproses akun Google.",
    };
  }

  // Clear any stale pre-signup pending registration for this verified Google email
  await params.db
    .delete(pendingRegistrations)
    .where(eq(pendingRegistrations.email, normalizedEmail));

  const session = await createSessionForUser({
    db: params.db,
    user,
    now,
  });

  return { ok: true, data: session };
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

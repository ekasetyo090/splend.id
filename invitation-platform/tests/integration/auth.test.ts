import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "@/core/security/crypto";
import {
  createDb,
  passwordResetTokens,
  pendingRegistrations,
  sessions,
  users,
} from "@/db/client";
import { POST as forgotPasswordPost } from "@/pages/api/auth/forgot-password";
import { GET as googleAuthGet } from "@/pages/api/auth/google/index";
import { handleGoogleCallback } from "@/pages/api/auth/google/callback";
import { POST as loginPost } from "@/pages/api/auth/login";
import { POST as logoutPost } from "@/pages/api/auth/logout";
import { GET as meGet } from "@/pages/api/auth/me";
import { POST as registerPost } from "@/pages/api/auth/register";
import { POST as verifyRegisterPost } from "@/pages/api/auth/register/verify";
import { POST as resetPasswordPost } from "@/pages/api/auth/reset-password";
import {
  buildGoogleOAuthStateCookie,
  GOOGLE_OAUTH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/services/auth/cookies";
import type { GoogleOAuthProvider } from "@/services/auth/google.provider";
import { authMiddlewareHandler } from "@/services/auth/middleware";
import type { AppEnv } from "@/services/config/env";
import {
  clearMockEmailOutbox,
  getLatestMockEmailFor,
  getMockEmailOutbox,
} from "@/services/email/mock.provider";
import {
  extractOtpCodeFromEmailText,
  registerAndVerifyTestUser,
} from "./helpers/auth";

function createTestContext(
  request: Request,
  locals: Partial<App.Locals> = { user: null },
): APIContext {
  const url = new URL(request.url);
  return {
    request,
    url,
    locals: { user: null, ...locals } as App.Locals,
    params: {},
    props: {},
    redirect(path: string, status = 302) {
      return new Response(null, {
        status,
        headers: { Location: path },
      });
    },
  } as unknown as APIContext;
}

function getSetCookies(headers: Headers): string[] {
  const withGetSetCookie = headers as Headers & {
    getSetCookie?: () => string[];
  };
  if (typeof withGetSetCookie.getSetCookie === "function") {
    return withGetSetCookie.getSetCookie();
  }
  const single = headers.get("Set-Cookie");
  return single ? [single] : [];
}

function extractSessionCookiePair(headers: Headers): string {
  const cookies = getSetCookies(headers);
  for (const header of cookies) {
    const pair = header.split(";")[0]?.trim();
    if (pair && pair.startsWith(`${SESSION_COOKIE_NAME}=`) && !pair.endsWith("=")) {
      return pair;
    }
  }
  throw new Error(`Expected session Set-Cookie header, got: ${cookies.join(" | ")}`);
}

function extractResetTokenFromEmailText(text: string | undefined): string {
  const match = text?.match(/resetToken=([A-Za-z0-9%._-]+)/);
  if (!match?.[1]) {
    throw new Error(`Reset token not found in email text: ${text ?? ""}`);
  }
  return decodeURIComponent(match[1]);
}

describe("Auth Email+Password (Pre-Signup OTP), Google OAuth, Password Reset & Security Integration", () => {
  beforeEach(async () => {
    clearMockEmailOutbox();
    const db = createDb(env.DB);
    await db.delete(passwordResetTokens);
    await db.delete(pendingRegistrations);
    await db.delete(sessions);
    await db.delete(users);
  });

  it("sends 1 Pre-Signup OTP email without creating user/session yet, blocks pre-verify login, then verifies OTP to issue session cookie and support /me & logout", async () => {
    const resReg = await registerPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Andi Pratama",
            email: "Andi@Example.com",
            password: "PasswordKuat123",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );

    expect(resReg.status).toBe(200);
    expect(resReg.headers.get("Set-Cookie")).toBeNull();
    const regBody = (await resReg.json()) as {
      ok: boolean;
      data: {
        verificationRequired: boolean;
        email: string;
        expiresInSeconds: number;
      };
    };
    expect(regBody).toEqual({
      ok: true,
      data: {
        verificationRequired: true,
        email: "andi@example.com",
        expiresInSeconds: 600,
      },
    });

    // Exactly 1 OTP email sent
    expect(getMockEmailOutbox()).toHaveLength(1);
    const otpEmail = getLatestMockEmailFor("andi@example.com");
    expect(otpEmail).toBeDefined();
    expect(otpEmail?.html).toContain("Andi Pratama");
    const otpCode = extractOtpCodeFromEmailText(otpEmail?.text);

    // User row must NOT exist yet, pending_registrations row MUST exist
    const db = createDb(env.DB);
    const [unverifiedUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, "andi@example.com"))
      .limit(1);
    expect(unverifiedUser).toBeUndefined();

    const [pendingRow] = await db
      .select()
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.email, "andi@example.com"))
      .limit(1);
    expect(pendingRow).toBeDefined();
    expect(pendingRow?.attempts).toBe(0);

    // Login before OTP verification MUST fail
    const preVerifyLogin = await loginPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "andi@example.com",
            password: "PasswordKuat123",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(preVerifyLogin.status).toBe(401);

    // Verify OTP -> 201 Created, user moved to users, pending deleted, session cookie set
    const resVerify = await verifyRegisterPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "ANDI@example.com",
            code: otpCode,
          }),
        }),
      ),
    );
    expect(resVerify.status).toBe(201);
    // Verification itself sends 0 extra emails
    expect(getMockEmailOutbox()).toHaveLength(1);

    const setCookie = resVerify.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Lax");

    const [createdUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, "andi@example.com"))
      .limit(1);
    expect(createdUser?.role).toBe("client");
    expect(createdUser?.authProvider).toBe("email_password");

    const [deletedPending] = await db
      .select()
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.email, "andi@example.com"))
      .limit(1);
    expect(deletedPending).toBeUndefined();

    const cookiePair = extractSessionCookiePair(resVerify.headers);

    const resMe = await meGet(
      createTestContext(
        new Request("https://test.example.com/api/auth/me", {
          method: "GET",
          headers: { Cookie: cookiePair },
        }),
      ),
    );
    expect(resMe.status).toBe(200);
    const meBody = (await resMe.json()) as {
      ok: boolean;
      data: {
        user: {
          email: string;
          name: string;
          role: string;
          authProvider: string;
        };
      };
    };
    expect(meBody.data.user).toMatchObject({
      email: "andi@example.com",
      name: "Andi Pratama",
      role: "client",
      authProvider: "email_password",
    });

    const resLogout = await logoutPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/logout", {
          method: "POST",
          headers: { Cookie: cookiePair },
        }),
      ),
    );
    expect(resLogout.status).toBe(200);
    expect(resLogout.headers.get("Set-Cookie")).toContain("Max-Age=0");

    const resMeAfterLogout = await meGet(
      createTestContext(
        new Request("https://test.example.com/api/auth/me", {
          method: "GET",
          headers: { Cookie: cookiePair },
        }),
      ),
    );
    expect(resMeAfterLogout.status).toBe(401);
  });

  it("tracks wrong OTP attempts, blocks after 5 failed attempts with 429, resets on resend, and rejects expired/unknown OTPs", async () => {
    const db = createDb(env.DB);
    const targetEmail = "otp-guard@example.com";

    // Unknown pending email -> 400 INVALID_OTP
    const unknownVerify = await verifyRegisterPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "unknown-pending@example.com",
            code: "123456",
          }),
        }),
      ),
    );
    expect(unknownVerify.status).toBe(400);
    expect(((await unknownVerify.json()) as { error: { code: string } }).error.code).toBe(
      "INVALID_OTP",
    );

    const regRes = await registerPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "OTP Guard",
            email: targetEmail,
            password: "Password123!",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(regRes.status).toBe(200);

    const validOtp = extractOtpCodeFromEmailText(
      getLatestMockEmailFor(targetEmail)?.text,
    );
    const wrongOtp = validOtp === "000000" ? "111111" : "000000";

    // 5 wrong attempts -> each returns 400 INVALID_OTP and increments attempts
    for (let attempt = 1; attempt <= 5; attempt++) {
      const wrongRes = await verifyRegisterPost(
        createTestContext(
          new Request("https://test.example.com/api/auth/register/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: targetEmail,
              code: wrongOtp,
            }),
          }),
        ),
      );
      expect(wrongRes.status).toBe(400);
      expect(((await wrongRes.json()) as { error: { code: string } }).error.code).toBe(
        "INVALID_OTP",
      );

      const [pending] = await db
        .select()
        .from(pendingRegistrations)
        .where(eq(pendingRegistrations.email, targetEmail))
        .limit(1);
      expect(pending?.attempts).toBe(attempt);
    }

    // 6th attempt (> 5 attempts) -> rejected with 429 TOO_MANY_ATTEMPTS
    const lockedRes = await verifyRegisterPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: targetEmail,
            code: validOtp,
          }),
        }),
      ),
    );
    expect(lockedRes.status).toBe(429);
    expect(((await lockedRes.json()) as { error: { code: string } }).error.code).toBe(
      "TOO_MANY_ATTEMPTS",
    );

    // Resending via /api/auth/register resets attempts to 0 and sends new OTP
    const resendRes = await registerPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "OTP Guard Updated",
            email: targetEmail,
            password: "PasswordBaru123!",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(resendRes.status).toBe(200);
    const [refreshedPending] = await db
      .select()
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.email, targetEmail))
      .limit(1);
    expect(refreshedPending?.attempts).toBe(0);

    // Expired OTP -> 400 OTP_EXPIRED
    await db
      .update(pendingRegistrations)
      .set({ expiresAt: "2020-01-01T00:00:00.000Z" })
      .where(eq(pendingRegistrations.email, targetEmail));

    const refreshedOtp = extractOtpCodeFromEmailText(
      getLatestMockEmailFor(targetEmail)?.text,
    );
    const expiredRes = await verifyRegisterPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: targetEmail,
            code: refreshedOtp,
          }),
        }),
      ),
    );
    expect(expiredRes.status).toBe(400);
    expect(((await expiredRes.json()) as { error: { code: string } }).error.code).toBe(
      "OTP_EXPIRED",
    );
  });

  it("rejects duplicate email registration with 409 (and handles race condition on verify)", async () => {
    await registerAndVerifyTestUser({
      name: "Pertama",
      email: "dup@example.com",
      password: "Password123!",
    });
    clearMockEmailOutbox();

    const resDup = await registerPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Kedua",
            email: "DUP@example.com",
            password: "PasswordLain123!",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(resDup.status).toBe(409);
    const dupBody = (await resDup.json()) as { error: { code: string } };
    expect(dupBody.error.code).toBe("EMAIL_ALREADY_EXISTS");
    expect(getMockEmailOutbox()).toHaveLength(0);

    // Race condition: pending exists, then user is created before verify
    const raceEmail = "race@example.com";
    const raceReg = await registerPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Race Pending",
            email: raceEmail,
            password: "Password123!",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(raceReg.status).toBe(200);
    const raceOtp = extractOtpCodeFromEmailText(
      getLatestMockEmailFor(raceEmail)?.text,
    );

    const db = createDb(env.DB);
    const now = new Date().toISOString();
    await db.insert(users).values({
      id: crypto.randomUUID(),
      email: raceEmail,
      name: "Google Race Winner",
      role: "client",
      authProvider: "google",
      passwordHash: null,
      googleSub: "google-race-sub",
      createdAt: now,
      updatedAt: now,
    });

    const raceVerifyRes = await verifyRegisterPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/register/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: raceEmail,
            code: raceOtp,
          }),
        }),
      ),
    );
    expect(raceVerifyRes.status).toBe(409);
    expect(
      ((await raceVerifyRes.json()) as { error: { code: string } }).error.code,
    ).toBe("EMAIL_ALREADY_EXISTS");

    const [remainingPending] = await db
      .select()
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.email, raceEmail))
      .limit(1);
    expect(remainingPending).toBeUndefined();
  });

  it("ignores role injection (anti-privilege escalation) on register and verify", async () => {
    const { user } = await registerAndVerifyTestUser({
      name: "Attacker",
      email: "attacker-reg@example.com",
      password: "Password123!",
      extraRegisterBody: { role: "admin" },
      extraVerifyBody: { role: "admin" },
    });
    expect(user.role).toBe("client");

    const db = createDb(env.DB);
    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    expect(dbUser?.role).toBe("client");
  });

  it("logs in with correct password (0 emails sent) and returns generic 401 on wrong password or unknown email", async () => {
    await registerAndVerifyTestUser({
      name: "Siti Rahma",
      email: "siti@example.com",
      password: "PasswordBenar123",
    });
    clearMockEmailOutbox();

    const resOk = await loginPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "SITI@example.com",
            password: "PasswordBenar123",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(resOk.status).toBe(200);
    expect(getMockEmailOutbox()).toHaveLength(0);

    const resWrongPass = await loginPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "siti@example.com",
            password: "PasswordSalah999",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(resWrongPass.status).toBe(401);
    const wrongPassBody = (await resWrongPass.json()) as {
      error: { code: string; message: string };
    };

    const resUnknownEmail = await loginPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "tidakada@example.com",
            password: "PasswordSalah999",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(resUnknownEmail.status).toBe(401);
    const unknownBody = (await resUnknownEmail.json()) as {
      error: { code: string; message: string };
    };

    // Anti-user-enumeration: identical error code & message
    expect(wrongPassBody.error.code).toBe("INVALID_CREDENTIALS");
    expect(unknownBody.error.code).toBe("INVALID_CREDENTIALS");
    expect(wrongPassBody.error.message).toBe("Email atau password salah.");
    expect(unknownBody.error.message).toBe(wrongPassBody.error.message);
  });

  it("guides Google-only users (password_hash = null) when attempting password login", async () => {
    const db = createDb(env.DB);
    const now = new Date().toISOString();
    await db.insert(users).values({
      id: crypto.randomUUID(),
      email: "googleonly@example.com",
      name: "Google User",
      role: "client",
      authProvider: "google",
      passwordHash: null,
      googleSub: "google-sub-only-1",
      createdAt: now,
      updatedAt: now,
    });

    const res = await loginPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "googleonly@example.com",
            password: "AnyPassword123",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe("PASSWORD_NOT_SET");
    expect(body.error.message).toMatch(/Google/i);
    expect(body.error.message).toMatch(/Lupa Password/i);
  });

  it("rejects failed Turnstile verification with 403 on register, login, and forgot-password", async () => {
    const endpoints = [
      {
        handler: registerPost,
        url: "https://test.example.com/api/auth/register",
        body: {
          name: "Bot",
          email: "bot@example.com",
          password: "Password123!",
          turnstileToken: "invalid-turnstile-token",
        },
      },
      {
        handler: loginPost,
        url: "https://test.example.com/api/auth/login",
        body: {
          email: "bot@example.com",
          password: "Password123!",
          turnstileToken: "invalid-turnstile-token",
        },
      },
      {
        handler: forgotPasswordPost,
        url: "https://test.example.com/api/auth/forgot-password",
        body: {
          email: "bot@example.com",
          turnstileToken: "invalid-turnstile-token",
        },
      },
    ];

    for (const item of endpoints) {
      const res = await item.handler(
        createTestContext(
          new Request(item.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(item.body),
          }),
        ),
      );
      expect(res.status).toBe(403);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("TURNSTILE_FAILED");
    }
  });

  it("completes forgot-password + reset-password flow, prevents enumeration, and revokes all existing sessions", async () => {
    // Unknown email still returns generic 200 OK and sends 0 emails
    const unknownRes = await forgotPasswordPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "ghost@example.com",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(unknownRes.status).toBe(200);
    expect(getMockEmailOutbox()).toHaveLength(0);

    // Register user and keep active session cookie
    const { cookie: oldSessionCookie } = await registerAndVerifyTestUser({
      name: "Budi Santoso",
      email: "budi@example.com",
      password: "OldPassword123",
    });

    // Request password reset
    const forgotRes = await forgotPasswordPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "budi@example.com",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(forgotRes.status).toBe(200);

    const sentEmail = getLatestMockEmailFor("budi@example.com");
    expect(sentEmail).toBeDefined();
    const resetToken = extractResetTokenFromEmailText(sentEmail?.text);

    // Reset password with valid token
    const resetRes = await resetPasswordPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: resetToken,
            newPassword: "NewPassword456!",
          }),
        }),
      ),
    );
    expect(resetRes.status).toBe(200);

    // Old session MUST be revoked
    const meOldRes = await meGet(
      createTestContext(
        new Request("https://test.example.com/api/auth/me", {
          method: "GET",
          headers: { Cookie: oldSessionCookie },
        }),
      ),
    );
    expect(meOldRes.status).toBe(401);

    // Reusing consumed token must fail with 400
    const replayRes = await resetPasswordPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: resetToken,
            newPassword: "AnotherPassword789!",
          }),
        }),
      ),
    );
    expect(replayRes.status).toBe(400);

    // Old password no longer works, new password works
    const oldLoginRes = await loginPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "budi@example.com",
            password: "OldPassword123",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(oldLoginRes.status).toBe(401);

    const newLoginRes = await loginPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "budi@example.com",
            password: "NewPassword456!",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(newLoginRes.status).toBe(200);
  });

  it("rejects weak passwords with 400 VALIDATION_ERROR on register and reset-password while still allowing legacy passwords on login", async () => {
    const weakPasswords = ["password123", "PASSWORD123", "Password", "Ab1"];

    for (const weakPassword of weakPasswords) {
      const regRes = await registerPost(
        createTestContext(
          new Request("https://test.example.com/api/auth/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: "Weak Pass User",
              email: "weak@example.com",
              password: weakPassword,
              turnstileToken: "valid-mock-token",
            }),
          }),
        ),
      );
      expect(regRes.status).toBe(400);
      const regBody = (await regRes.json()) as { error: { code: string } };
      expect(regBody.error.code).toBe("VALIDATION_ERROR");

      const resetRes = await resetPasswordPost(
        createTestContext(
          new Request("https://test.example.com/api/auth/reset-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token: "valid-length-reset-token-123456",
              newPassword: weakPassword,
            }),
          }),
        ),
      );
      expect(resetRes.status).toBe(400);
      const resetBody = (await resetRes.json()) as { error: { code: string } };
      expect(resetBody.error.code).toBe("VALIDATION_ERROR");
    }

    // Legacy user with simple password stored in DB can still log in
    const db = createDb(env.DB);
    const now = new Date().toISOString();
    await db.insert(users).values({
      id: crypto.randomUUID(),
      email: "legacy@example.com",
      name: "Legacy User",
      role: "client",
      authProvider: "email_password",
      passwordHash: await hashPassword("legacypass"),
      googleSub: null,
      createdAt: now,
      updatedAt: now,
    });

    const legacyLoginRes = await loginPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "legacy@example.com",
            password: "legacypass",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    expect(legacyLoginRes.status).toBe(200);
  });

  it("rejects expired password reset tokens", async () => {
    await registerAndVerifyTestUser({
      name: "Expired Reset",
      email: "expreset@example.com",
      password: "Password123!",
    });

    await forgotPasswordPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "expreset@example.com",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );

    const resetToken = extractResetTokenFromEmailText(
      getLatestMockEmailFor("expreset@example.com")?.text,
    );

    const db = createDb(env.DB);
    await db
      .update(passwordResetTokens)
      .set({ expiresAt: "2020-01-01T00:00:00.000Z" });

    const res = await resetPasswordPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: resetToken,
            newPassword: "NewPassword123!",
          }),
        }),
      ),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("RESET_TOKEN_EXPIRED");
  });

  it("handles Google OAuth start, state mismatch (400), new user creation, and safe account linking", async () => {
    const runtimeEnv = env as AppEnv;
    const prevClientId = runtimeEnv.GOOGLE_CLIENT_ID;
    const prevClientSecret = runtimeEnv.GOOGLE_CLIENT_SECRET;

    try {
      // 1. Unconfigured or placeholder Google OAuth -> redirects to /login?error=google_not_configured
      delete runtimeEnv.GOOGLE_CLIENT_ID;
      const unconfiguredRes = await googleAuthGet(
        createTestContext(
          new Request("https://test.example.com/api/auth/google"),
        ),
      );
      expect(unconfiguredRes.status).toBe(302);
      expect(unconfiguredRes.headers.get("Location")).toBe(
        "/login?error=google_not_configured",
      );

      runtimeEnv.GOOGLE_CLIENT_ID =
        "your-google-client-id.apps.googleusercontent.com";
      runtimeEnv.GOOGLE_CLIENT_SECRET = "your-google-client-secret";
      const placeholderRes = await googleAuthGet(
        createTestContext(
          new Request("https://test.example.com/api/auth/google"),
        ),
      );
      expect(placeholderRes.status).toBe(302);
      expect(placeholderRes.headers.get("Location")).toBe(
        "/login?error=google_not_configured",
      );

      // 2. Configured Google OAuth -> redirects to Google with PKCE + state cookie
      runtimeEnv.GOOGLE_CLIENT_ID = "test-google-client-id";
      runtimeEnv.GOOGLE_CLIENT_SECRET = "test-google-client-secret";

      const startRes = await googleAuthGet(
        createTestContext(
          new Request(
            "https://test.example.com/api/auth/google?redirect=%2Fdashboard%3Ftemplate%3Dthe-wedding-times",
          ),
        ),
      );
      expect(startRes.status).toBe(302);
      const location = startRes.headers.get("Location") ?? "";
      const googleUrl = new URL(location);
      expect(googleUrl.origin).toBe("https://accounts.google.com");
      expect(googleUrl.searchParams.get("client_id")).toBe(
        "test-google-client-id",
      );
      expect(googleUrl.searchParams.get("code_challenge_method")).toBe("S256");
      expect(googleUrl.searchParams.get("code_challenge")).toBeTruthy();
      const state = googleUrl.searchParams.get("state") ?? "";
      expect(state.length).toBeGreaterThan(10);

      const oauthCookieHeader = startRes.headers.get("Set-Cookie") ?? "";
      expect(oauthCookieHeader).toContain(`${GOOGLE_OAUTH_COOKIE_NAME}=`);
      expect(oauthCookieHeader).toContain("HttpOnly");
      const oauthCookiePair = oauthCookieHeader.split(";")[0]?.trim() ?? "";

      // 3. State mismatch -> 400 and clears cookie
      const mismatchRes = await handleGoogleCallback(
        createTestContext(
          new Request(
            "https://test.example.com/api/auth/google/callback?code=auth-code-1&state=tampered-state",
            { headers: { Cookie: oauthCookiePair } },
          ),
        ),
      );
      expect(mismatchRes.status).toBe(400);
      expect(mismatchRes.headers.get("Set-Cookie")).toContain("Max-Age=0");

      // 4. Successful callback for a brand new Google user
      const mockGoogleProvider: GoogleOAuthProvider = {
        async exchangeCodeForProfile() {
          return {
            sub: "google-sub-new-100",
            email: "newgoogle@example.com",
            emailVerified: true,
            name: "Google Baru",
          };
        },
      };

      clearMockEmailOutbox();
      const callbackRes = await handleGoogleCallback(
        createTestContext(
          new Request(
            `https://test.example.com/api/auth/google/callback?code=valid-code&state=${encodeURIComponent(state)}`,
            { headers: { Cookie: oauthCookiePair } },
          ),
        ),
        { googleProvider: mockGoogleProvider },
      );
      expect(callbackRes.status).toBe(302);
      expect(getMockEmailOutbox()).toHaveLength(0);
      expect(callbackRes.headers.get("Location")).toBe(
        "/dashboard?template=the-wedding-times",
      );

      const googleSessionCookie = extractSessionCookiePair(callbackRes.headers);
      const meRes = await meGet(
        createTestContext(
          new Request("https://test.example.com/api/auth/me", {
            headers: { Cookie: googleSessionCookie },
          }),
        ),
      );
      expect(meRes.status).toBe(200);
      const meBody = (await meRes.json()) as {
        data: { user: { email: string; role: string; authProvider: string } };
      };
      expect(meBody.data.user).toMatchObject({
        email: "newgoogle@example.com",
        role: "client",
        authProvider: "google",
      });

      // 5. Safe account linking: existing admin with passwordHash keeps role="admin" and passwordHash
      const db = createDb(env.DB);
      const existingHash = await hashPassword("AdminSecret123!");
      const adminId = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.insert(users).values({
        id: adminId,
        email: "admin-link@example.com",
        name: "Existing Admin",
        role: "admin",
        authProvider: "email_password",
        passwordHash: existingHash,
        googleSub: null,
        createdAt: now,
        updatedAt: now,
      });

      const linkStateCookie = buildGoogleOAuthStateCookie({
        state: "link-state-123",
        codeVerifier: "verifier-123",
        redirectTo: "/admin",
      }).split(";")[0]!;

      const linkProvider: GoogleOAuthProvider = {
        async exchangeCodeForProfile() {
          return {
            sub: "google-sub-admin-999",
            email: "admin-link@example.com",
            emailVerified: true,
            name: "Google Admin",
          };
        },
      };

      const linkRes = await handleGoogleCallback(
        createTestContext(
          new Request(
            "https://test.example.com/api/auth/google/callback?code=code-admin&state=link-state-123",
            { headers: { Cookie: linkStateCookie } },
          ),
        ),
        { googleProvider: linkProvider },
      );
      expect(linkRes.status).toBe(302);
      expect(linkRes.headers.get("Location")).toBe("/admin");

      const [linkedAdmin] = await db
        .select()
        .from(users)
        .where(eq(users.id, adminId))
        .limit(1);
      expect(linkedAdmin?.googleSub).toBe("google-sub-admin-999");
      expect(linkedAdmin?.role).toBe("admin");
      expect(linkedAdmin?.passwordHash).toBe(existingHash);
      expect(linkedAdmin?.authProvider).toBe("email_password");

      // 6. Rejects unverified Google email
      const unverifiedProvider: GoogleOAuthProvider = {
        async exchangeCodeForProfile() {
          return {
            sub: "google-sub-unverified",
            email: "unverified@example.com",
            emailVerified: false,
            name: "Unverified",
          };
        },
      };
      const unverifiedRes = await handleGoogleCallback(
        createTestContext(
          new Request(
            "https://test.example.com/api/auth/google/callback?code=code-unv&state=link-state-123",
            { headers: { Cookie: linkStateCookie } },
          ),
        ),
        { googleProvider: unverifiedProvider },
      );
      expect(unverifiedRes.status).toBe(302);
      expect(unverifiedRes.headers.get("Location")).toBe(
        "/login?error=google_email_unverified",
      );
    } finally {
      runtimeEnv.GOOGLE_CLIENT_ID = prevClientId;
      runtimeEnv.GOOGLE_CLIENT_SECRET = prevClientSecret;
    }
  });

  it("protects /dashboard/* and /api/dashboard/* via auth middleware", async () => {
    const nextOk = async () => new Response("allowed", { status: 200 });

    const apiRes = (await authMiddlewareHandler(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations"),
      ),
      nextOk,
    )) as Response;
    expect(apiRes.status).toBe(401);

    const pageRes = (await authMiddlewareHandler(
      createTestContext(
        new Request("https://test.example.com/dashboard/invitations"),
      ),
      nextOk,
    )) as Response;
    expect(pageRes.status).toBe(302);
    expect(pageRes.headers.get("Location")).toBe(
      "/login?redirect=%2Fdashboard%2Finvitations",
    );

    const { cookie: cookiePair } = await registerAndVerifyTestUser({
      name: "Member Test",
      email: "member@example.com",
      password: "Password123!",
    });

    const authedContext = createTestContext(
      new Request("https://test.example.com/dashboard", {
        headers: { Cookie: cookiePair },
      }),
    );
    const authedRes = (await authMiddlewareHandler(
      authedContext,
      nextOk,
    )) as Response;
    expect(authedRes.status).toBe(200);
    expect(authedContext.locals.user?.email).toBe("member@example.com");
  });
});

import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { authOtps, createDb, sessions, users } from "@/db/client";
import { GET as meGet } from "@/pages/api/auth/me";
import { POST as logoutPost } from "@/pages/api/auth/logout";
import { POST as requestOtpPost } from "@/pages/api/auth/request-otp";
import { POST as verifyOtpPost } from "@/pages/api/auth/verify-otp";
import { SESSION_COOKIE_NAME } from "@/services/auth/cookies";
import { authMiddlewareHandler } from "@/services/auth/middleware";
import {
  clearMockEmailOutbox,
  getLatestMockEmailFor,
} from "@/services/email/mock.provider";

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

function extractOtpFromEmailText(text: string | undefined): string {
  const match = text?.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error(`OTP code not found in email text: ${text ?? ""}`);
  }
  return match[1];
}

function extractSessionCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) {
    throw new Error("Expected Set-Cookie header");
  }
  const cookiePair = setCookieHeader.split(";")[0]?.trim();
  if (!cookiePair || !cookiePair.startsWith(`${SESSION_COOKIE_NAME}=`)) {
    throw new Error(`Unexpected Set-Cookie header: ${setCookieHeader}`);
  }
  return cookiePair;
}

describe("Auth OTP, Session Cookie, Turnstile & Middleware Integration", () => {
  beforeEach(async () => {
    clearMockEmailOutbox();
    const db = createDb(env.DB);
    await db.delete(sessions);
    await db.delete(authOtps);
    await db.delete(users);
  });

  it("rejects request-otp when Turnstile token is invalid", async () => {
    const req = new Request("https://test.example.com/api/auth/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "andi@example.com",
        turnstileToken: "invalid-turnstile-token",
      }),
    });

    const res = await requestOtpPost(createTestContext(req));
    expect(res.status).toBe(403);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("TURNSTILE_FAILED");
  });

  it("completes OTP login -> sets HttpOnly/Secure/SameSite=Lax cookie -> /api/auth/me -> logout invalidates session", async () => {
    // 1. Request OTP
    const reqOtp = new Request("https://test.example.com/api/auth/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "Andi@Example.com",
        turnstileToken: "valid-mock-token",
      }),
    });
    const resOtp = await requestOtpPost(createTestContext(reqOtp));
    expect(resOtp.status).toBe(200);

    const emailRecord = getLatestMockEmailFor("andi@example.com");
    expect(emailRecord).toBeDefined();
    const otpCode = extractOtpFromEmailText(emailRecord?.text);

    // 2. Verify OTP
    const reqVerify = new Request("https://test.example.com/api/auth/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "andi@example.com",
        code: otpCode,
        name: "Andi Pratama",
      }),
    });
    const resVerify = await verifyOtpPost(createTestContext(reqVerify));
    expect(resVerify.status).toBe(200);

    const setCookie = resVerify.headers.get("Set-Cookie");
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Lax");

    const cookiePair = extractSessionCookiePair(setCookie);

    // 3. GET /api/auth/me with cookie succeeds
    const reqMe = new Request("https://test.example.com/api/auth/me", {
      method: "GET",
      headers: { Cookie: cookiePair },
    });
    const resMe = await meGet(createTestContext(reqMe));
    expect(resMe.status).toBe(200);
    const meBody = (await resMe.json()) as {
      ok: boolean;
      data: { user: { email: string; name: string; role: string } };
    };
    expect(meBody.ok).toBe(true);
    expect(meBody.data.user.email).toBe("andi@example.com");
    expect(meBody.data.user.name).toBe("Andi Pratama");
    expect(meBody.data.user.role).toBe("client");

    // 4. Logout deletes session and clears cookie
    const reqLogout = new Request("https://test.example.com/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookiePair },
    });
    const resLogout = await logoutPost(createTestContext(reqLogout));
    expect(resLogout.status).toBe(200);
    expect(resLogout.headers.get("Set-Cookie")).toContain("Max-Age=0");

    // 5. Old cookie can no longer be used on /api/auth/me
    const reqMeAfterLogout = new Request("https://test.example.com/api/auth/me", {
      method: "GET",
      headers: { Cookie: cookiePair },
    });
    const resMeAfterLogout = await meGet(createTestContext(reqMeAfterLogout));
    expect(resMeAfterLogout.status).toBe(401);
  });

  it("blocks OTP verification after more than 5 wrong attempts (429)", async () => {
    const reqOtp = new Request("https://test.example.com/api/auth/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "brute@example.com",
        turnstileToken: "valid-mock-token",
      }),
    });
    await requestOtpPost(createTestContext(reqOtp));

    const emailRecord = getLatestMockEmailFor("brute@example.com");
    const realCode = extractOtpFromEmailText(emailRecord?.text);
    const wrongCode = realCode === "000000" ? "111111" : "000000";

    for (let i = 0; i < 5; i++) {
      const resWrong = await verifyOtpPost(
        createTestContext(
          new Request("https://test.example.com/api/auth/verify-otp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: "brute@example.com",
              code: wrongCode,
            }),
          }),
        ),
      );
      expect(resWrong.status).toBe(400);
    }

    // 6th attempt must be rejected with 429 even with the real code
    const resLocked = await verifyOtpPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "brute@example.com",
            code: realCode,
          }),
        }),
      ),
    );
    expect(resLocked.status).toBe(429);
    const body = (await resLocked.json()) as { error: { code: string } };
    expect(body.error.code).toBe("TOO_MANY_ATTEMPTS");
  });

  it("rejects expired OTP codes", async () => {
    const reqOtp = new Request("https://test.example.com/api/auth/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "expired@example.com",
        turnstileToken: "valid-mock-token",
      }),
    });
    await requestOtpPost(createTestContext(reqOtp));

    const emailRecord = getLatestMockEmailFor("expired@example.com");
    const otpCode = extractOtpFromEmailText(emailRecord?.text);

    // Force OTP expiration in D1
    const db = createDb(env.DB);
    await db
      .update(authOtps)
      .set({ expiresAt: "2020-01-01T00:00:00.000Z" })
      .where(eq(authOtps.email, "expired@example.com"));

    const resVerify = await verifyOtpPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "expired@example.com",
            code: otpCode,
          }),
        }),
      ),
    );
    expect(resVerify.status).toBe(400);
    const body = (await resVerify.json()) as { error: { code: string } };
    expect(body.error.code).toBe("OTP_EXPIRED");
  });

  it("protects /dashboard/* and /api/dashboard/* via auth middleware", async () => {
    const nextOk = async () => new Response("allowed", { status: 200 });

    // Unauthenticated API request -> 401 JSON
    const apiContext = createTestContext(
      new Request("https://test.example.com/api/dashboard/invitations"),
    );
    const apiRes = (await authMiddlewareHandler(apiContext, nextOk)) as Response;
    expect(apiRes.status).toBe(401);

    // Unauthenticated page request -> redirect to /login
    const pageContext = createTestContext(
      new Request("https://test.example.com/dashboard/invitations"),
    );
    const pageRes = (await authMiddlewareHandler(pageContext, nextOk)) as Response;
    expect(pageRes.status).toBe(302);
    expect(pageRes.headers.get("Location")).toBe(
      "/login?redirect=%2Fdashboard%2Finvitations",
    );

    // Authenticated request -> passes through with locals.user populated
    await requestOtpPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/request-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "member@example.com",
            turnstileToken: "valid-mock-token",
          }),
        }),
      ),
    );
    const code = extractOtpFromEmailText(
      getLatestMockEmailFor("member@example.com")?.text,
    );
    const verifyRes = await verifyOtpPost(
      createTestContext(
        new Request("https://test.example.com/api/auth/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "member@example.com", code }),
        }),
      ),
    );
    const cookiePair = extractSessionCookiePair(verifyRes.headers.get("Set-Cookie"));

    const authedContext = createTestContext(
      new Request("https://test.example.com/dashboard", {
        headers: { Cookie: cookiePair },
      }),
    );
    const authedRes = (await authMiddlewareHandler(authedContext, nextOk)) as Response;
    expect(authedRes.status).toBe(200);
    expect(authedContext.locals.user?.email).toBe("member@example.com");
  });
});

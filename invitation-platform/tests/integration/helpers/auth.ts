import type { APIContext } from "astro";
import { expect } from "vitest";
import { POST as registerPost } from "@/pages/api/auth/register";
import { POST as verifyRegisterPost } from "@/pages/api/auth/register/verify";
import { SESSION_COOKIE_NAME } from "@/services/auth/cookies";
import { getLatestMockEmailFor } from "@/services/email/mock.provider";

export function createAuthTestContext(
  request: Request,
  params: Record<string, string> = {},
  locals: Partial<App.Locals> = { user: null },
): APIContext {
  const url = new URL(request.url);
  return {
    request,
    url,
    locals: { user: null, ...locals } as App.Locals,
    params,
    props: {},
    redirect(path: string, status = 302) {
      return new Response(null, {
        status,
        headers: { Location: path },
      });
    },
  } as unknown as APIContext;
}

export function extractOtpCodeFromEmailText(text: string | undefined): string {
  const match = text?.match(/Kode OTP:\s*(\d{6})\b/) ?? text?.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error(`6-digit OTP not found in email text: ${text ?? ""}`);
  }
  return match[1];
}

export function extractSessionCookiePairFromHeaders(headers: Headers): string {
  const withGetSetCookie = headers as Headers & {
    getSetCookie?: () => string[];
  };
  const cookies =
    typeof withGetSetCookie.getSetCookie === "function"
      ? withGetSetCookie.getSetCookie()
      : headers.get("Set-Cookie")
        ? [headers.get("Set-Cookie")!]
        : [];

  for (const header of cookies) {
    const pair = header.split(";")[0]?.trim();
    if (pair && pair.startsWith(`${SESSION_COOKIE_NAME}=`) && !pair.endsWith("=")) {
      return pair;
    }
  }
  throw new Error(`Expected session Set-Cookie header, got: ${cookies.join(" | ")}`);
}

export async function registerAndVerifyTestUser(params: {
  email: string;
  name?: string;
  password?: string;
  extraRegisterBody?: Record<string, unknown>;
  extraVerifyBody?: Record<string, unknown>;
}): Promise<{
  cookie: string;
  user: { id: string; email: string; name: string; role: string; authProvider: string };
  verifyResponse: Response;
}> {
  const regRes = await registerPost(
    createAuthTestContext(
      new Request("https://test.example.com/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: params.name ?? "Pengguna Test",
          email: params.email,
          password: params.password ?? "PasswordTest123!",
          turnstileToken: "valid-mock-token",
          ...(params.extraRegisterBody ?? {}),
        }),
      }),
    ),
  );
  expect(regRes.status).toBe(200);

  const sentEmail = getLatestMockEmailFor(params.email);
  expect(sentEmail).toBeDefined();
  const otpCode = extractOtpCodeFromEmailText(sentEmail?.text);

  const verifyRes = await verifyRegisterPost(
    createAuthTestContext(
      new Request("https://test.example.com/api/auth/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: params.email,
          code: otpCode,
          ...(params.extraVerifyBody ?? {}),
        }),
      }),
    ),
  );
  expect(verifyRes.status).toBe(201);

  const verifyBody = (await verifyRes.json()) as {
    ok: true;
    data: {
      user: { id: string; email: string; name: string; role: string; authProvider: string };
    };
  };

  return {
    cookie: extractSessionCookiePairFromHeaders(verifyRes.headers),
    user: verifyBody.data.user,
    verifyResponse: verifyRes,
  };
}

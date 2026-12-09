import type { MiddlewareHandler } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { parseCookieHeader, SESSION_COOKIE_NAME } from "@/services/auth/cookies";
import { getSessionUser } from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonError } from "@/services/http/response";

export function isProtectedApiPath(pathname: string): boolean {
  return (
    pathname === "/api/dashboard" ||
    pathname.startsWith("/api/dashboard/") ||
    pathname === "/api/payments/checkout" ||
    pathname === "/api/payments/mock-complete" ||
    pathname.startsWith("/api/payments/orders/")
  );
}

export function isProtectedPagePath(pathname: string): boolean {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}

export const authMiddlewareHandler: MiddlewareHandler = async (context, next) => {
  const { pathname, search } = context.url;
  const sessionToken = parseCookieHeader(
    context.request.headers.get("cookie"),
    SESSION_COOKIE_NAME,
  );

  if (sessionToken) {
    const runtimeEnv = env as AppEnv;
    const db = createDb(runtimeEnv.DB);
    context.locals.user = await getSessionUser({ db, sessionToken });
  } else {
    context.locals.user = null;
  }

  if (isProtectedApiPath(pathname) && !context.locals.user) {
    return jsonError(
      "UNAUTHORIZED",
      "Autentikasi diperlukan untuk mengakses endpoint ini.",
      401,
    );
  }

  if (isProtectedPagePath(pathname) && !context.locals.user) {
    const target = `${pathname}${search}`;
    return context.redirect(`/login?redirect=${encodeURIComponent(target)}`);
  }

  return next();
};

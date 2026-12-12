import type { MiddlewareHandler } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { parseCookieHeader, SESSION_COOKIE_NAME } from "@/services/auth/cookies";
import { getSessionUser } from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonError } from "@/services/http/response";

export function isAdminApiPath(pathname: string): boolean {
  return pathname === "/api/admin" || pathname.startsWith("/api/admin/");
}

export function isAdminPagePath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function isProtectedApiPath(pathname: string): boolean {
  return (
    pathname === "/api/dashboard" ||
    pathname.startsWith("/api/dashboard/") ||
    pathname === "/api/credits" ||
    pathname.startsWith("/api/credits/") ||
    pathname === "/api/payments/checkout" ||
    pathname === "/api/payments/validate-promo" ||
    pathname === "/api/payments/mock-complete" ||
    pathname.startsWith("/api/payments/orders/")
  );
}

export function isProtectedPagePath(pathname: string): boolean {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}

function buildAdminForbiddenHtml(): Response {
  const html = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>403 Akses Ditolak — Dear Cupid</title>
  </head>
  <body style="margin:0;background:#FAF7F2;color:#1A1816;font-family:'Plus Jakarta Sans',system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;">
    <main style="max-width:460px;width:100%;border:1px solid #E6DDD0;background:#FFFFFF;padding:36px;text-align:center;">
      <p style="margin:0;font-size:11px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;color:#9E7B42;">403 FORBIDDEN</p>
      <h1 style="margin:10px 0 8px;font-family:Georgia,serif;font-size:30px;font-weight:500;">Akses Khusus Administrator</h1>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#6B6257;">Akun Anda tidak memiliki hak akses administrator untuk membuka halaman ini.</p>
      <a href="/dashboard" style="display:inline-block;border-radius:9999px;background:#1A1816;color:#FAF7F2;padding:12px 24px;font-size:12px;font-weight:600;letter-spacing:0.12em;text-decoration:none;text-transform:uppercase;">Kembali ke Dashboard</a>
    </main>
  </body>
</html>`;
  return new Response(html, {
    status: 403,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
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

  if (isAdminApiPath(pathname)) {
    if (!context.locals.user) {
      return jsonError(
        "UNAUTHORIZED",
        "Autentikasi diperlukan untuk mengakses endpoint admin.",
        401,
      );
    }
    if (context.locals.user.role !== "admin") {
      return jsonError(
        "FORBIDDEN",
        "Akses ditolak. Hanya administrator yang dapat mengakses endpoint ini.",
        403,
      );
    }
  }

  if (isAdminPagePath(pathname)) {
    if (!context.locals.user) {
      const accept = context.request.headers.get("accept") ?? "";
      if (accept.includes("text/html")) {
        const target = `${pathname}${search}`;
        return context.redirect(`/login?redirect=${encodeURIComponent(target)}`);
      }
      return jsonError(
        "UNAUTHORIZED",
        "Autentikasi diperlukan untuk mengakses halaman admin.",
        401,
      );
    }
    if (context.locals.user.role !== "admin") {
      const accept = context.request.headers.get("accept") ?? "";
      if (accept.includes("text/html")) {
        return buildAdminForbiddenHtml();
      }
      return jsonError(
        "FORBIDDEN",
        "Akses ditolak. Hanya administrator yang dapat mengakses halaman ini.",
        403,
      );
    }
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

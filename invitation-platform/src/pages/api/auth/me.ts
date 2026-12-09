import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { parseCookieHeader, SESSION_COOKIE_NAME } from "@/services/auth/cookies";
import { getSessionUser } from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";

export const GET: APIRoute = async ({ request, locals }) => {
  let user = locals.user ?? null;

  if (!user) {
    const sessionToken = parseCookieHeader(
      request.headers.get("cookie"),
      SESSION_COOKIE_NAME,
    );
    if (sessionToken) {
      const runtimeEnv = env as AppEnv;
      const db = createDb(runtimeEnv.DB);
      user = await getSessionUser({ db, sessionToken });
    }
  }

  if (!user) {
    return jsonError("UNAUTHORIZED", "Silakan login terlebih dahulu.", 401);
  }

  return jsonOk({ user });
};

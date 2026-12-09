import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  buildClearSessionCookie,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
} from "@/services/auth/cookies";
import { logoutSession } from "@/services/auth/service";
import type { AppEnv } from "@/services/config/env";
import { jsonOk } from "@/services/http/response";

export const POST: APIRoute = async ({ request }) => {
  const sessionToken = parseCookieHeader(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME,
  );

  if (sessionToken) {
    const runtimeEnv = env as AppEnv;
    const db = createDb(runtimeEnv.DB);
    await logoutSession({ db, sessionToken });
  }

  return jsonOk({ loggedOut: true }, 200, {
    "Set-Cookie": buildClearSessionCookie(),
  });
};

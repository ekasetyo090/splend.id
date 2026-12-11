import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import { listAdminUsers } from "@/services/admin/admin.service";
import { resolveAdminUser } from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonOk } from "@/services/http/response";

export const GET: APIRoute = async ({ request, locals, url }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const auth = await resolveAdminUser(request, locals, db);
  if (!auth.ok) {
    return auth.response;
  }

  const q = url.searchParams.get("q")?.trim() || undefined;
  const partnersOnlyRaw = url.searchParams.get("partnersOnly")?.trim();
  const partnersOnly = partnersOnlyRaw === "1" || partnersOnlyRaw === "true";

  const users = await listAdminUsers({ db, q, partnersOnly });
  return jsonOk({ users });
};

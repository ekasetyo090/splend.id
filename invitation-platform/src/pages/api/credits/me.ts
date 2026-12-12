import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { getUserCreditsOverview } from "@/services/credits/credits.service";
import { jsonOk } from "@/services/http/response";

export const GET: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  const overview = await getUserCreditsOverview({ db, user });
  return jsonOk(overview);
};

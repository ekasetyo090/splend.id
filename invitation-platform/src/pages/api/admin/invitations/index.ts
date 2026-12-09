import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { createDb } from "@/db/client";
import { searchAdminInvitations } from "@/services/admin/admin.service";
import { resolveAdminUser } from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";

const StatusFilterSchema = z.enum([
  "draft",
  "published",
  "expired",
  "archived",
]);

export const GET: APIRoute = async ({ request, locals, url }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const auth = await resolveAdminUser(request, locals, db);
  if (!auth.ok) {
    return auth.response;
  }

  const searchParams = (url ?? new URL(request.url)).searchParams;
  const q = searchParams.get("q") ?? undefined;
  const rawStatus = searchParams.get("status")?.trim();

  let status: z.infer<typeof StatusFilterSchema> | undefined;
  if (rawStatus && rawStatus !== "all") {
    const parsedStatus = StatusFilterSchema.safeParse(rawStatus);
    if (!parsedStatus.success) {
      return jsonError(
        "VALIDATION_ERROR",
        "Filter status undangan tidak valid.",
        400,
      );
    }
    status = parsedStatus.data;
  }

  const invitations = await searchAdminInvitations({
    db,
    q,
    status,
  });

  return jsonOk({ invitations });
};

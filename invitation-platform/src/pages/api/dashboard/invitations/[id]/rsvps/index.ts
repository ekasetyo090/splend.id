import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";
import { buildRsvpCsv, listDashboardRsvps } from "@/services/rsvp/rsvp.service";

export const GET: APIRoute = async ({ request, locals, params, url }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  const invitationId = params.id ?? "";
  if (!invitationId) {
    return jsonError("INVALID_ID", "ID undangan tidak valid.", 400);
  }

  const result = await listDashboardRsvps({
    db,
    invitationId,
    user,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  if (url.searchParams.get("format") === "csv") {
    const csv = buildRsvpCsv(result.data.rsvps);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="rsvp-${result.data.slug}.csv"`,
      },
    });
  }

  return jsonOk({
    rsvps: result.data.rsvps,
    summary: result.data.summary,
  });
};

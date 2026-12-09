import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";
import { listPublicInvitationRsvps } from "@/services/rsvp/rsvp.service";

export const GET: APIRoute = async ({ params }) => {
  const slug = params.slug ?? "";
  if (!slug) {
    return jsonError("INVITATION_NOT_FOUND", "Undangan tidak ditemukan.", 404);
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const result = await listPublicInvitationRsvps({ db, slug });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";
import { deleteInvitationMedia } from "@/services/storage/media.service";

export const DELETE: APIRoute = async ({ request, locals, params }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  const invitationId = params.id ?? "";
  const assetId = params.assetId ?? "";
  if (!invitationId || !assetId) {
    return jsonError("INVALID_ID", "Parameter undangan atau aset tidak valid.", 400);
  }

  const result = await deleteInvitationMedia({
    db,
    bucket: runtimeEnv.MEDIA_BUCKET,
    invitationId,
    assetId,
    user,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

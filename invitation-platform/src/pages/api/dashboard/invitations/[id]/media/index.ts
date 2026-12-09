import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";
import {
  listInvitationMedia,
  uploadInvitationMedia,
} from "@/services/storage/media.service";

export const GET: APIRoute = async ({ request, locals, params }) => {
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

  const baseUrl = runtimeEnv.APP_BASE_URL || new URL(request.url).origin;
  const result = await listInvitationMedia({
    db,
    invitationId,
    user,
    baseUrl,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

export const POST: APIRoute = async ({ request, locals, params }) => {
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

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError(
      "INVALID_FORM_DATA",
      "Permintaan upload harus berupa multipart/form-data.",
      400,
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return jsonError(
      "MISSING_FILE",
      "Field 'file' wajib disertakan dalam form upload.",
      400,
    );
  }

  const baseUrl = runtimeEnv.APP_BASE_URL || new URL(request.url).origin;
  const result = await uploadInvitationMedia({
    db,
    bucket: runtimeEnv.MEDIA_BUCKET,
    invitationId,
    user,
    file: fileEntry,
    baseUrl,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 201);
};

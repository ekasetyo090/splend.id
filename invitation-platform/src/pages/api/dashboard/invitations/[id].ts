import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import {
  deleteInvitationDraft,
  getInvitationDetail,
  updateInvitation,
  UpdateInvitationInputSchema,
} from "@/services/dashboard/invitations.service";
import { jsonError, jsonOk } from "@/services/http/response";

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
  const result = await getInvitationDetail({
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

export const PATCH: APIRoute = async ({ request, locals, params }) => {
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "Format body JSON tidak valid.", 400);
  }

  let normalizedBody: unknown = rawBody;
  if (rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)) {
    const obj = rawBody as Record<string, unknown>;
    let dataPayload = obj.data;
    const rawDataJson = obj.dataJson ?? obj.data_json;
    if (dataPayload === undefined && rawDataJson !== undefined) {
      if (typeof rawDataJson === "string") {
        try {
          dataPayload = JSON.parse(rawDataJson);
        } catch {
          return jsonError(
            "VALIDATION_ERROR",
            "Format JSON pada data_json tidak valid.",
            400,
          );
        }
      } else {
        dataPayload = rawDataJson;
      }
    }

    normalizedBody = {
      templateId: obj.templateId ?? obj.template_id,
      slug: obj.slug,
      data: dataPayload,
    };
  }

  const parsed = UpdateInvitationInputSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data pembaruan undangan tidak valid.",
      400,
    );
  }

  const result = await updateInvitation({
    db,
    invitationId,
    user,
    input: parsed.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

export const DELETE: APIRoute = async ({ request, locals, params }) => {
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

  const result = await deleteInvitationDraft({
    db,
    bucket: runtimeEnv.MEDIA_BUCKET,
    invitationId,
    user,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

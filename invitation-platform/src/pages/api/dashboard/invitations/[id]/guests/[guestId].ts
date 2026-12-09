import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import {
  deleteInvitationGuest,
  updateInvitationGuest,
  UpdateGuestInputSchema,
} from "@/services/dashboard/guests.service";
import { jsonError, jsonOk } from "@/services/http/response";

export const PATCH: APIRoute = async ({ request, locals, params }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  const invitationId = params.id ?? "";
  const guestId = params.guestId ?? "";
  if (!invitationId || !guestId) {
    return jsonError("INVALID_ID", "Parameter undangan atau tamu tidak valid.", 400);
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
    const rawIsSent = obj.isSent ?? obj.is_sent;
    normalizedBody = {
      name: obj.name,
      phone: obj.phone,
      groupLabel: obj.groupLabel ?? obj.group_label,
      isSent:
        typeof rawIsSent === "number" ? rawIsSent === 1 : rawIsSent,
    };
  }

  const parsed = UpdateGuestInputSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data pembaruan tamu tidak valid.",
      400,
    );
  }

  const baseUrl = runtimeEnv.APP_BASE_URL || new URL(request.url).origin;
  const result = await updateInvitationGuest({
    db,
    invitationId,
    guestId,
    user,
    input: parsed.data,
    baseUrl,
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
  const guestId = params.guestId ?? "";
  if (!invitationId || !guestId) {
    return jsonError("INVALID_ID", "Parameter undangan atau tamu tidak valid.", 400);
  }

  const result = await deleteInvitationGuest({
    db,
    invitationId,
    guestId,
    user,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

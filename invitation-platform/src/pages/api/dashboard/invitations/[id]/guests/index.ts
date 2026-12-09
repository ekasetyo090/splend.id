import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import {
  BulkCreateGuestsInputSchema,
  createInvitationGuests,
  GuestItemInputSchema,
  listInvitationGuests,
} from "@/services/dashboard/guests.service";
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
  const result = await listInvitationGuests({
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "Format body JSON tidak valid.", 400);
  }

  let itemsToCreate: Array<{
    name: string;
    phone?: string | null;
    groupLabel?: string | null;
  }>;

  if (
    rawBody &&
    typeof rawBody === "object" &&
    !Array.isArray(rawBody) &&
    "guests" in rawBody
  ) {
    const parsedBulk = BulkCreateGuestsInputSchema.safeParse(rawBody);
    if (!parsedBulk.success) {
      return jsonError(
        "VALIDATION_ERROR",
        parsedBulk.error.issues[0]?.message ?? "Daftar tamu tidak valid.",
        400,
      );
    }
    itemsToCreate = parsedBulk.data.guests;
  } else {
    const normalized =
      rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
        ? {
            name: (rawBody as Record<string, unknown>).name,
            phone: (rawBody as Record<string, unknown>).phone,
            groupLabel:
              (rawBody as Record<string, unknown>).groupLabel ??
              (rawBody as Record<string, unknown>).group_label,
          }
        : rawBody;
    const parsedSingle = GuestItemInputSchema.safeParse(normalized);
    if (!parsedSingle.success) {
      return jsonError(
        "VALIDATION_ERROR",
        parsedSingle.error.issues[0]?.message ?? "Data tamu tidak valid.",
        400,
      );
    }
    itemsToCreate = [parsedSingle.data];
  }

  const baseUrl = runtimeEnv.APP_BASE_URL || new URL(request.url).origin;
  const result = await createInvitationGuests({
    db,
    invitationId,
    user,
    items: itemsToCreate,
    baseUrl,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 201);
};

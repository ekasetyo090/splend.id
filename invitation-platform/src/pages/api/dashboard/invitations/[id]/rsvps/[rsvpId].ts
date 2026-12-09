import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";
import { moderateDashboardRsvp } from "@/services/rsvp/rsvp.service";

const ModerateRsvpSchema = z.object({
  isHidden: z.boolean(),
});

export const PATCH: APIRoute = async ({ request, locals, params }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  const invitationId = params.id ?? "";
  const rsvpId = params.rsvpId ?? "";
  if (!invitationId || !rsvpId) {
    return jsonError("INVALID_ID", "Parameter undangan atau RSVP tidak valid.", 400);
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
    const rawIsHidden = obj.isHidden ?? obj.is_hidden;
    normalizedBody = {
      isHidden:
        typeof rawIsHidden === "number" ? rawIsHidden === 1 : rawIsHidden,
    };
  }

  const parsed = ModerateRsvpSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      "Field isHidden wajib berupa boolean.",
      400,
    );
  }

  const result = await moderateDashboardRsvp({
    db,
    invitationId,
    rsvpId,
    user,
    isHidden: parsed.data.isHidden,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

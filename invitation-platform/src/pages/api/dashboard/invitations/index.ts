import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import {
  createInvitationDraft,
  CreateInvitationInputSchema,
  listUserInvitations,
} from "@/services/dashboard/invitations.service";
import { jsonError, jsonOk } from "@/services/http/response";

export const GET: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  const items = await listUserInvitations(db, user);
  return jsonOk({ invitations: items });
};

export const POST: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError("INVALID_JSON", "Format body JSON tidak valid.", 400);
  }

  const normalized =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? {
          templateId:
            (rawBody as Record<string, unknown>).templateId ??
            (rawBody as Record<string, unknown>).template_id,
          slug: (rawBody as Record<string, unknown>).slug,
          data: (rawBody as Record<string, unknown>).data,
        }
      : rawBody;

  const parsed = CreateInvitationInputSchema.safeParse(normalized);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data undangan tidak valid.",
      400,
    );
  }

  const result = await createInvitationDraft({
    db,
    user,
    templateId: parsed.data.templateId,
    slug: parsed.data.slug,
    data: parsed.data.data,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 201);
};

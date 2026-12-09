import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";
import {
  PublicRsvpInputSchema,
  submitPublicRsvp,
} from "@/services/rsvp/rsvp.service";
import { createTurnstileVerifier } from "@/services/turnstile/verifier";

export const POST: APIRoute = async ({ request, params }) => {
  const slug = params.slug ?? "";
  if (!slug) {
    return jsonError("INVITATION_NOT_FOUND", "Undangan tidak ditemukan.", 404);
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
    normalizedBody = {
      guestName: obj.guestName ?? obj.guest_name,
      attendance: obj.attendance,
      guestCount: obj.guestCount ?? obj.guest_count ?? 1,
      message: obj.message ?? "",
      turnstileToken: obj.turnstileToken ?? obj.turnstile_token ?? "",
    };
  }

  const parsed = PublicRsvpInputSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Data RSVP tidak valid.",
      400,
    );
  }

  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const turnstileVerifier = createTurnstileVerifier(runtimeEnv);
  const remoteIp = request.headers.get("CF-Connecting-IP");

  const result = await submitPublicRsvp({
    db,
    turnstileVerifier,
    slug,
    input: parsed.data,
    remoteIp,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data, 201);
};

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import type { AppEnv } from "@/services/config/env";
import { getLatestMockEmailFor } from "@/services/email/mock.provider";
import { jsonError, jsonOk } from "@/services/http/response";

export const GET: APIRoute = async ({ url }) => {
  const runtimeEnv = env as AppEnv;
  if ((runtimeEnv.EMAIL_PROVIDER ?? "mock") !== "mock") {
    return jsonError(
      "MOCK_DISABLED",
      "Mock email outbox hanya tersedia saat EMAIL_PROVIDER=mock.",
      403,
    );
  }

  const email = url.searchParams.get("email")?.trim().toLowerCase() ?? "";
  if (!email) {
    return jsonError("VALIDATION_ERROR", "Parameter email wajib diisi.", 400);
  }

  const latest = getLatestMockEmailFor(email);
  if (!latest) {
    return jsonError(
      "EMAIL_NOT_FOUND",
      `Belum ada email mock untuk ${email}.`,
      404,
    );
  }

  return jsonOk({ email: latest });
};

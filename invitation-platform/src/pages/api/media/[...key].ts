import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { isValidMediaR2Key } from "@/core/security/media";
import type { AppEnv } from "@/services/config/env";
import { jsonError } from "@/services/http/response";

export const GET: APIRoute = async ({ params }) => {
  const key = params.key ?? "";
  if (!isValidMediaR2Key(key)) {
    return jsonError("NOT_FOUND", "Media tidak ditemukan.", 404);
  }

  const runtimeEnv = env as AppEnv;
  const object = await runtimeEnv.MEDIA_BUCKET.get(key);
  if (!object) {
    return jsonError("NOT_FOUND", "Media tidak ditemukan.", 404);
  }

  const headers = new Headers();
  headers.set(
    "Content-Type",
    object.httpMetadata?.contentType ?? "application/octet-stream",
  );
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");

  return new Response(object.body, {
    status: 200,
    headers,
  });
};

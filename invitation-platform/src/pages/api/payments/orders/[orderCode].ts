import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  resolveAuthenticatedUser,
  unauthorizedResponse,
} from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";
import { getOwnedOrderByCode } from "@/services/payment/payment.service";

export const GET: APIRoute = async ({ request, locals, params }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const user = await resolveAuthenticatedUser(request, locals, db);
  if (!user) {
    return unauthorizedResponse();
  }

  const orderCode = params.orderCode ?? "";
  if (!orderCode) {
    return jsonError("INVALID_ORDER_CODE", "Kode order wajib diisi.", 400);
  }

  const result = await getOwnedOrderByCode({
    db,
    orderCode,
    user,
  });

  if (!result.ok) {
    return jsonError(result.code, result.message, result.status);
  }

  return jsonOk(result.data);
};

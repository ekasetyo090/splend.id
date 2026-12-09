import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import {
  AdminOrdersFilterSchema,
  listAdminOrders,
} from "@/services/admin/admin.service";
import { resolveAdminUser } from "@/services/auth/session";
import type { AppEnv } from "@/services/config/env";
import { jsonError, jsonOk } from "@/services/http/response";

export const GET: APIRoute = async ({ request, locals, url }) => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const auth = await resolveAdminUser(request, locals, db);
  if (!auth.ok) {
    return auth.response;
  }

  const searchParams = (url ?? new URL(request.url)).searchParams;
  const rawStatus = searchParams.get("status")?.trim();
  const rawQ = searchParams.get("q")?.trim();
  const rawLimit = searchParams.get("limit");

  const parsed = AdminOrdersFilterSchema.safeParse({
    status: rawStatus && rawStatus !== "all" ? rawStatus : undefined,
    q: rawQ || undefined,
    limit: rawLimit ? Number(rawLimit) : undefined,
  });

  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Parameter filter order tidak valid.",
      400,
    );
  }

  const orders = await listAdminOrders({
    db,
    status: parsed.data.status,
    q: parsed.data.q,
    limit: parsed.data.limit,
  });

  return jsonOk({ orders });
};

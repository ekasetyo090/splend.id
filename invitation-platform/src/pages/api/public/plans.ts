import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { createDb } from "@/db/client";
import type { AppEnv } from "@/services/config/env";
import { jsonOk } from "@/services/http/response";
import { listActivePlans } from "@/services/payment/payment.service";

export const GET: APIRoute = async () => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);
  const plans = await listActivePlans(db);

  return jsonOk({ plans });
};

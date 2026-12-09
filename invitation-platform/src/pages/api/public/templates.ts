import type { APIRoute } from "astro";
import { asc, eq } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { createDb, templates } from "@/db/client";
import type { AppEnv } from "@/services/config/env";
import { jsonOk } from "@/services/http/response";

export const GET: APIRoute = async () => {
  const runtimeEnv = env as AppEnv;
  const db = createDb(runtimeEnv.DB);

  const rows = await db
    .select({
      id: templates.id,
      name: templates.name,
      category: templates.category,
      description: templates.description,
      thumbnailUrl: templates.thumbnailUrl,
      sortOrder: templates.sortOrder,
    })
    .from(templates)
    .where(eq(templates.isActive, 1))
    .orderBy(asc(templates.sortOrder));

  return jsonOk({ templates: rows });
};

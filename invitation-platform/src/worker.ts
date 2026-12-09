import { handle } from "@astrojs/cloudflare/handler";
import { handleScheduled } from "@/cron/daily-maintenance";

export default {
  fetch: handle,
  scheduled: handleScheduled,
} satisfies ExportedHandler<Cloudflare.Env>;

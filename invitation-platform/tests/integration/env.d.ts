/// <reference types="astro/client" />
/// <reference types="@cloudflare/vitest-plugin/types" />

declare module "*.astro" {
  const Component: Parameters<
    import("astro/container").experimental_AstroContainer["renderToResponse"]
  >[0];
  export default Component;
}

declare namespace Cloudflare {
  interface Env {
    TEST_MIGRATIONS?: import("cloudflare:test").D1Migration[];
    SESSION_SECRET?: string;
    EMAIL_PROVIDER?: string;
    RESEND_API_KEY?: string;
    EMAIL_FROM?: string;
    TURNSTILE_SECRET_KEY?: string;
    PUBLIC_TURNSTILE_SITE_KEY?: string;
    APP_BASE_URL?: string;
  }
}

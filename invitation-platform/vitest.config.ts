import path from "node:path";
import astro from "@astrojs/vite-plugin-astro";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig, defineProject } from "vitest/config";

export default defineConfig(async () => {
  const migrationsPath = path.resolve(import.meta.dirname, "drizzle");
  const migrations = await readD1Migrations(migrationsPath);

  return {
    test: {
      projects: [
        defineProject({
          resolve: {
            alias: {
              "@": path.resolve(import.meta.dirname, "src"),
            },
          },
          test: {
            name: "unit",
            include: ["tests/unit/**/*.test.ts"],
            environment: "node",
          },
        }),
        defineProject({
          resolve: {
            alias: {
              "@": path.resolve(import.meta.dirname, "src"),
            },
          },
          plugins: [
            astro(),
            cloudflareTest({
              main: "./tests/integration/worker-entry.ts",
              wrangler: {
                configPath: "./wrangler.jsonc",
              },
              miniflare: {
                bindings: {
                  TEST_MIGRATIONS: migrations,
                  EMAIL_PROVIDER: "mock",
                  PAYMENT_PROVIDER: "mock",
                  FINTAR_API_KEY: "ft_test_integration_key",
                  FINTAR_WEBHOOK_SECRET: "whsec_integration_test_secret",
                  TURNSTILE_SECRET_KEY: "mock",
                  SESSION_SECRET: "test-session-secret-minimum-32-chars",
                  APP_BASE_URL: "https://test.example.com",
                },
              },
            }),
          ],
          test: {
            name: "integration",
            include: ["tests/integration/**/*.test.ts"],
            setupFiles: ["./tests/integration/setup.ts"],
          },
        }),
      ],
    },
  };
});

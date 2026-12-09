import type { AppEnv } from "@/services/config/env";
import { MockEmailProvider } from "./mock.provider";
import { ResendEmailProvider } from "./resend.provider";
import type { EmailProvider } from "./types";

export function createEmailProvider(env: AppEnv): EmailProvider {
  const provider = env.EMAIL_PROVIDER ?? "mock";

  if (provider === "mock") {
    return new MockEmailProvider();
  }

  if (provider === "resend") {
    return new ResendEmailProvider({
      apiKey: env.RESEND_API_KEY ?? "",
      from: env.EMAIL_FROM ?? "",
    });
  }

  throw new Error(`EMAIL_PROVIDER tidak dikenal: ${provider}`);
}

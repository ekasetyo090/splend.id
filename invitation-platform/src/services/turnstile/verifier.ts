import type { AppEnv } from "@/services/config/env";
import type {
  TurnstileVerifier,
  TurnstileVerifyInput,
  TurnstileVerifyResult,
} from "./types";

const CLOUDFLARE_TEST_ALWAYS_PASS_SECRET = "1x0000000000000000000000000000000AA";
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export class MockTurnstileVerifier implements TurnstileVerifier {
  async verify(input: TurnstileVerifyInput): Promise<TurnstileVerifyResult> {
    const token = input.token.trim();
    if (!token || token.length > 2048) {
      return { success: false, errorCodes: ["missing-input-response"] };
    }
    if (token === "invalid-turnstile-token" || token === "invalid") {
      return { success: false, errorCodes: ["invalid-input-response"] };
    }
    return { success: true };
  }
}

export class CloudflareTurnstileVerifier implements TurnstileVerifier {
  private readonly secretKey: string;

  constructor(secretKey: string) {
    this.secretKey = secretKey;
  }

  async verify(input: TurnstileVerifyInput): Promise<TurnstileVerifyResult> {
    if (
      !this.secretKey ||
      typeof input.token !== "string" ||
      input.token.trim().length === 0 ||
      input.token.length > 2048
    ) {
      return { success: false, errorCodes: ["invalid-input-response"] };
    }

    const body = new URLSearchParams({
      secret: this.secretKey,
      response: input.token,
    });
    if (input.remoteIp) {
      body.set("remoteip", input.remoteIp);
    }

    try {
      const response = await fetch(SITEVERIFY_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        signal: AbortSignal.timeout(10_000),
        body,
      });

      if (!response.ok) {
        return { success: false, errorCodes: [`http-${response.status}`] };
      }

      const data = (await response.json()) as {
        success?: boolean;
        "error-codes"?: string[];
      };

      return {
        success: data.success === true,
        errorCodes: data["error-codes"],
      };
    } catch {
      return { success: false, errorCodes: ["network-error"] };
    }
  }
}

export function createTurnstileVerifier(env: AppEnv): TurnstileVerifier {
  const secret = env.TURNSTILE_SECRET_KEY;

  if (secret === "mock" || secret === CLOUDFLARE_TEST_ALWAYS_PASS_SECRET) {
    return new MockTurnstileVerifier();
  }

  // In local/test mode when EMAIL_PROVIDER is mock and TURNSTILE_SECRET_KEY is not set,
  // allow MockTurnstileVerifier only if secret is explicitly absent during local mock testing.
  if (!secret && env.EMAIL_PROVIDER === "mock") {
    return new MockTurnstileVerifier();
  }

  return new CloudflareTurnstileVerifier(secret ?? "");
}

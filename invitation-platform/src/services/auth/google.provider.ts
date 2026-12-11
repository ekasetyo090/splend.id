const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";

function isPlaceholderOAuthValue(value: string | undefined): boolean {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return true;
  }

  const lower = trimmed.toLowerCase();
  return (
    lower.startsWith("your-") ||
    lower.startsWith("your_") ||
    lower.includes("replace-with") ||
    lower.includes("replace_with") ||
    lower.includes("example") ||
    lower.includes("placeholder") ||
    lower.startsWith("http://") ||
    lower.startsWith("https://")
  );
}

/**
 * Checks whether Google OAuth credentials are configured with non-empty,
 * non-placeholder values (ignoring .dev.vars.example sample strings).
 */
export function isGoogleOAuthConfigured(env: {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}): boolean {
  return (
    !isPlaceholderOAuthValue(env.GOOGLE_CLIENT_ID) &&
    !isPlaceholderOAuthValue(env.GOOGLE_CLIENT_SECRET)
  );
}

export interface GoogleUserProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export interface GoogleOAuthProvider {
  exchangeCodeForProfile(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<GoogleUserProfile>;
}

export class GoogleOAuthError extends Error {
  readonly code: "TOKEN_EXCHANGE_FAILED" | "USERINFO_FAILED" | "INVALID_PROFILE";

  constructor(
    code: "TOKEN_EXCHANGE_FAILED" | "USERINFO_FAILED" | "INVALID_PROFILE",
    message: string,
  ) {
    super(message);
    this.code = code;
  }
}

export function buildGoogleAuthorizationUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", params.state);
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export class HttpGoogleOAuthProvider implements GoogleOAuthProvider {
  private readonly clientId: string;
  private readonly clientSecret: string;

  constructor(params: { clientId: string; clientSecret: string }) {
    this.clientId = params.clientId;
    this.clientSecret = params.clientSecret;
  }

  async exchangeCodeForProfile(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<GoogleUserProfile> {
    const tokenBody = new URLSearchParams({
      code: params.code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
      code_verifier: params.codeVerifier,
    });

    const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: tokenBody,
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenRes.ok) {
      throw new GoogleOAuthError(
        "TOKEN_EXCHANGE_FAILED",
        `Google token endpoint returned HTTP ${tokenRes.status}`,
      );
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
    };

    if (!tokenJson.access_token) {
      throw new GoogleOAuthError(
        "TOKEN_EXCHANGE_FAILED",
        "Google token response missing access_token",
      );
    }

    const userRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!userRes.ok) {
      throw new GoogleOAuthError(
        "USERINFO_FAILED",
        `Google userinfo endpoint returned HTTP ${userRes.status}`,
      );
    }

    const userJson = (await userRes.json()) as {
      sub?: unknown;
      email?: unknown;
      email_verified?: unknown;
      name?: unknown;
    };

    if (
      typeof userJson.sub !== "string" ||
      !userJson.sub.trim() ||
      typeof userJson.email !== "string" ||
      !userJson.email.trim()
    ) {
      throw new GoogleOAuthError(
        "INVALID_PROFILE",
        "Google userinfo response missing sub or email",
      );
    }

    const email = userJson.email.trim().toLowerCase();
    const rawName =
      typeof userJson.name === "string" && userJson.name.trim()
        ? userJson.name.trim()
        : email.split("@")[0] || "Pengguna";

    return {
      sub: userJson.sub.trim(),
      email,
      emailVerified: userJson.email_verified === true,
      name: rawName.slice(0, 100),
    };
  }
}

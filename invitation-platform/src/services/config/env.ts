export interface RuntimeSecretsAndVars {
  APP_BASE_URL?: string;
  SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  EMAIL_PROVIDER?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  TURNSTILE_SECRET_KEY?: string;
  PUBLIC_TURNSTILE_SITE_KEY?: string;
  PAYMENT_PROVIDER?: string;
  TRIPAY_ENV?: string;
  TRIPAY_API_KEY?: string;
  TRIPAY_PRIVATE_KEY?: string;
  TRIPAY_MERCHANT_CODE?: string;
}

export type AppEnv = Cloudflare.Env & RuntimeSecretsAndVars;

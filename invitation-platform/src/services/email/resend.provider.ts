import type { EmailProvider, SendEmailInput } from "./types";

export interface ResendEmailProviderConfig {
  apiKey: string;
  from: string;
}

export class ResendEmailProvider implements EmailProvider {
  readonly providerName = "resend" as const;
  private readonly apiKey: string;
  private readonly from: string;

  constructor(config: ResendEmailProviderConfig) {
    if (!config.apiKey) {
      throw new Error("RESEND_API_KEY wajib dikonfigurasi untuk ResendEmailProvider.");
    }
    if (!config.from) {
      throw new Error("EMAIL_FROM wajib dikonfigurasi untuk ResendEmailProvider.");
    }
    this.apiKey = config.apiKey;
    this.from = config.from;
  }

  async send(input: SendEmailInput): Promise<void> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        from: this.from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(`Resend API error (${response.status}): ${errorText}`);
    }
  }
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailProvider {
  readonly providerName: "mock" | "resend";
  send(input: SendEmailInput): Promise<void>;
}

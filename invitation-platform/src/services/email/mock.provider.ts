import type { EmailProvider, SendEmailInput } from "./types";

export interface SentEmailRecord extends SendEmailInput {
  sentAt: string;
}

const outbox: SentEmailRecord[] = [];

export class MockEmailProvider implements EmailProvider {
  readonly providerName = "mock" as const;

  async send(input: SendEmailInput): Promise<void> {
    outbox.push({
      ...input,
      sentAt: new Date().toISOString(),
    });
  }
}

export function getMockEmailOutbox(): readonly SentEmailRecord[] {
  return outbox;
}

export function getLatestMockEmailFor(email: string): SentEmailRecord | undefined {
  const target = email.trim().toLowerCase();
  for (let i = outbox.length - 1; i >= 0; i--) {
    const record = outbox[i];
    if (record && record.to.trim().toLowerCase() === target) {
      return record;
    }
  }
  return undefined;
}

export function clearMockEmailOutbox(): void {
  outbox.length = 0;
}

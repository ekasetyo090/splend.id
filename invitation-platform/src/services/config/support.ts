import type { RuntimeSecretsAndVars } from "./env";

export interface SupportContactInfo {
  hasWhatsapp: boolean;
  whatsappNumber: string | null;
  whatsappUrl: string | null;
  emailAddress: string;
  emailUrl: string;
}

const DEFAULT_SUPPORT_EMAIL = "halo@dearcupid.my.id";
const DEFAULT_WHATSAPP_MESSAGE =
  "Halo Admin Dear Cupid, saya ingin bertanya mengenai layanan undangan digital Dear Cupid.";

/**
 * Resolves sanitized admin support links from runtime environment variables.
 */
export function resolveSupportContact(
  env: Pick<
    RuntimeSecretsAndVars,
    "PUBLIC_SUPPORT_WHATSAPP" | "PUBLIC_SUPPORT_EMAIL"
  >,
  customMessage = DEFAULT_WHATSAPP_MESSAGE,
): SupportContactInfo {
  const rawWhatsapp = (env.PUBLIC_SUPPORT_WHATSAPP ?? "").trim();
  const whatsappNumber = /^\d{6,16}$/.test(rawWhatsapp) ? rawWhatsapp : null;
  const whatsappUrl = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(customMessage)}`
    : null;

  const rawEmail = (env.PUBLIC_SUPPORT_EMAIL ?? "").trim();
  const emailAddress = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
    ? rawEmail
    : DEFAULT_SUPPORT_EMAIL;
  const emailUrl = `mailto:${emailAddress}?subject=${encodeURIComponent("Pertanyaan Layanan Dear Cupid")}`;

  return {
    hasWhatsapp: whatsappUrl !== null,
    whatsappNumber,
    whatsappUrl,
    emailAddress,
    emailUrl,
  };
}

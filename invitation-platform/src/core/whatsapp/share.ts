export const DEFAULT_WHATSAPP_TEMPLATE =
  "Kepada Yth. {guestName},\n\nTanpa mengurangi rasa hormat, kami mengundang Anda untuk menghadiri acara pernikahan kami:\n{link}";

/**
 * Normalizes an Indonesian phone number to `628...` format.
 * Returns `null` if the input does not contain enough digits to form a valid phone number.
 */
export function normalizeIndonesianPhone(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) {
    return null;
  }

  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) {
    return null;
  }

  let normalized = digits;
  if (normalized.startsWith("0")) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith("8")) {
    normalized = `62${normalized}`;
  }

  if (normalized.length < 10 || normalized.length > 15) {
    return null;
  }

  return normalized;
}

/**
 * Builds a personalized invitation URL using `encodeURIComponent` so spaces become `%20`
 * and symbols like `&` become `%26` cleanly.
 */
export function buildPersonalInvitationLink(
  baseUrl: string,
  slug: string,
  guestName?: string | null,
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanSlug = slug.replace(/^\/+|\/+$/g, "");
  const trimmedGuest = guestName?.trim();

  if (!trimmedGuest) {
    return `${cleanBase}/u/${cleanSlug}`;
  }

  return `${cleanBase}/u/${cleanSlug}?to=${encodeURIComponent(trimmedGuest)}`;
}

/**
 * Renders the WhatsApp invitation message by substituting `{guestName}` and `{link}`.
 */
export function renderWhatsAppMessage(
  template: string,
  guestName: string,
  link: string,
): string {
  const effectiveTemplate = template.trim() ? template : DEFAULT_WHATSAPP_TEMPLATE;
  return effectiveTemplate
    .replaceAll("{guestName}", guestName.trim() || "Bapak/Ibu/Saudara/i")
    .replaceAll("{link}", link);
}

export interface BuildWhatsAppShareUrlInput {
  baseUrl: string;
  slug: string;
  guestName: string;
  phone?: string | null;
  messageTemplate?: string;
}

/**
 * Generates a `https://wa.me/...` share URL with pre-filled personalized message.
 */
export function buildWhatsAppShareUrl(input: BuildWhatsAppShareUrlInput): string {
  const link = buildPersonalInvitationLink(input.baseUrl, input.slug, input.guestName);
  const message = renderWhatsAppMessage(
    input.messageTemplate ?? DEFAULT_WHATSAPP_TEMPLATE,
    input.guestName,
    link,
  );
  const normalizedPhone = normalizeIndonesianPhone(input.phone);
  const encodedText = encodeURIComponent(message);

  if (normalizedPhone) {
    return `https://wa.me/${normalizedPhone}?text=${encodedText}`;
  }

  return `https://wa.me/?text=${encodedText}`;
}

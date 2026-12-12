import { describe, expect, it } from "vitest";
import { resolveSupportContact } from "@/services/config/support";

describe("resolveSupportContact", () => {
  it("falls back to default email and omits WhatsApp link when PUBLIC_SUPPORT_WHATSAPP is unset or invalid", () => {
    const empty = resolveSupportContact({});
    expect(empty.hasWhatsapp).toBe(false);
    expect(empty.whatsappNumber).toBeNull();
    expect(empty.whatsappUrl).toBeNull();
    expect(empty.emailAddress).toBe("halo@splend.id");
    expect(empty.emailUrl).toContain("mailto:halo@splend.id");

    const invalidWa = resolveSupportContact({
      PUBLIC_SUPPORT_WHATSAPP: "+62 812-3456-7890",
      PUBLIC_SUPPORT_EMAIL: "not-an-email",
    });
    expect(invalidWa.hasWhatsapp).toBe(false);
    expect(invalidWa.whatsappUrl).toBeNull();
    expect(invalidWa.emailAddress).toBe("halo@splend.id");
  });

  it("builds sanitized wa.me and mailto links when valid values are provided", () => {
    const valid = resolveSupportContact({
      PUBLIC_SUPPORT_WHATSAPP: "6281234567890",
      PUBLIC_SUPPORT_EMAIL: "support@splend.id",
    });
    expect(valid.hasWhatsapp).toBe(true);
    expect(valid.whatsappNumber).toBe("6281234567890");
    expect(valid.whatsappUrl).toMatch(/^https:\/\/wa\.me\/6281234567890\?text=/);
    expect(valid.emailAddress).toBe("support@splend.id");
    expect(valid.emailUrl).toContain("mailto:support@splend.id");
  });
});

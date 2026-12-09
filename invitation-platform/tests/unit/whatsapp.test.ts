import { describe, expect, it } from "vitest";
import {
  buildPersonalInvitationLink,
  buildWhatsAppShareUrl,
  normalizeIndonesianPhone,
} from "@/core/whatsapp/share";

describe("WhatsApp share & phone helpers", () => {
  it("encodes guest names with spaces and symbols using %20 and %26", () => {
    const link = buildPersonalInvitationLink(
      "https://undangan.example.com/",
      "andi-siti-2026",
      "Budi & Keluarga",
    );
    expect(link).toBe(
      "https://undangan.example.com/u/andi-siti-2026?to=Budi%20%26%20Keluarga",
    );
  });

  it("normalizes Indonesian phone numbers to 628...", () => {
    expect(normalizeIndonesianPhone("081234567890")).toBe("6281234567890");
    expect(normalizeIndonesianPhone("+62 812-3456-7890")).toBe("6281234567890");
    expect(normalizeIndonesianPhone("81234567890")).toBe("6281234567890");
    expect(normalizeIndonesianPhone("123")).toBeNull();
    expect(normalizeIndonesianPhone(null)).toBeNull();
  });

  it("builds a wa.me URL with normalized phone and personalized invitation link", () => {
    const url = buildWhatsAppShareUrl({
      baseUrl: "https://undangan.example.com",
      slug: "andi-siti-2026",
      guestName: "Budi & Keluarga",
      phone: "081234567890",
    });

    expect(url.startsWith("https://wa.me/6281234567890?text=")).toBe(true);
    const decodedMessage = decodeURIComponent(url.split("?text=")[1] ?? "");
    expect(decodedMessage).toContain("Budi & Keluarga");
    expect(decodedMessage).toContain(
      "https://undangan.example.com/u/andi-siti-2026?to=Budi%20%26%20Keluarga",
    );
  });
});

import { describe, expect, it } from "vitest";
import type { InvitationData } from "@/core/schemas/invitation";
import { resolveTemplateMedia } from "@/templates/shared/helpers";

function createSampleData(overrides?: Partial<InvitationData>): InvitationData {
  return {
    meta: {
      title: "The Wedding of Ratu & Bagus",
      openingQuote: "Bersama selamanya",
      coverImageUrl: "https://cdn.example.com/cover.webp",
      ...(overrides?.meta ?? {}),
    },
    couple: {
      groom: {
        fullName: "Bagus Pratama",
        nickName: "Bagus",
        parentsInfo: "Putra Bapak A & Ibu B",
        photoUrl: "https://cdn.example.com/groom.webp",
      },
      bride: {
        fullName: "Ratu Dewi",
        nickName: "Ratu",
        parentsInfo: "Putri Bapak C & Ibu D",
        photoUrl: "https://cdn.example.com/bride.webp",
      },
      ...(overrides?.couple ?? {}),
    },
    events: overrides?.events ?? [
      {
        title: "Akad Nikah",
        dateIso: "2027-08-15",
        startTime: "08:00 WIB",
        venueName: "Masjid Raya",
        address: "Jl. Merdeka No. 1, Jakarta",
      },
    ],
    gallery: overrides?.gallery ?? [
      "https://cdn.example.com/galeri-1.webp",
      "https://cdn.example.com/galeri-2.webp",
      "https://cdn.example.com/galeri-3.webp",
      "https://cdn.example.com/galeri-4.webp",
      "https://cdn.example.com/galeri-5.webp",
    ],
    stories: overrides?.stories ?? [
      {
        year: "2023",
        title: "Bertemu",
        description: "Pertama kali bertemu",
        photoUrl: "https://cdn.example.com/story-1.webp",
      },
    ],
    gifts: overrides?.gifts ?? {
      enabled: true,
      accounts: [],
    },
    settings: overrides?.settings ?? {
      rsvpEnabled: true,
      showWishes: true,
      whatsappMessageTemplate: "Halo {guestName} {link}",
    },
  };
}

describe("resolveTemplateMedia navThumbs", () => {
  it("falls back to automatic media when meta.navThumbs is omitted", () => {
    const data = createSampleData();
    const media = resolveTemplateMedia("full-foto", data);

    expect(media.navThumbs).toEqual([
      "https://cdn.example.com/galeri-1.webp",
      "https://cdn.example.com/bride.webp",
      "https://cdn.example.com/story-1.webp",
      "https://cdn.example.com/galeri-4.webp",
      "https://cdn.example.com/galeri-5.webp",
      "https://cdn.example.com/groom.webp",
    ]);
  });

  it("falls back to template default assets when gallery and stories are empty", () => {
    const data = createSampleData({
      gallery: [],
      stories: [],
    });
    const media = resolveTemplateMedia("instawedding", data);

    expect(media.navThumbs).toEqual([
      "/templates/instawedding/asset/galeri-1.webp",
      "https://cdn.example.com/bride.webp",
      "/templates/instawedding/asset/story-1.webp",
      "/templates/instawedding/asset/galeri-4.webp",
      "/templates/instawedding/asset/galeri-5.webp",
      "https://cdn.example.com/groom.webp",
    ]);
  });

  it("prioritizes custom meta.navThumbs for each of the 6 slots and keeps fallback for unset slots", () => {
    const data = createSampleData({
      meta: {
        title: "The Wedding of Ratu & Bagus",
        openingQuote: "Bersama selamanya",
        coverImageUrl: "https://cdn.example.com/cover.webp",
        navThumbs: {
          saveDate: "https://cdn.example.com/custom-save-date.webp",
          couple: "https://cdn.example.com/custom-couple.webp",
          story: "https://cdn.example.com/custom-story.webp",
          events: "https://cdn.example.com/custom-events.webp",
          gallery: "https://cdn.example.com/custom-gallery.webp",
          rsvp: "https://cdn.example.com/custom-rsvp.webp",
        },
      },
    });
    const media = resolveTemplateMedia("full-foto", data);

    expect(media.navThumbs).toEqual([
      "https://cdn.example.com/custom-save-date.webp",
      "https://cdn.example.com/custom-couple.webp",
      "https://cdn.example.com/custom-story.webp",
      "https://cdn.example.com/custom-events.webp",
      "https://cdn.example.com/custom-gallery.webp",
      "https://cdn.example.com/custom-rsvp.webp",
    ]);

    const partialData = createSampleData({
      meta: {
        title: "Partial",
        openingQuote: "",
        navThumbs: {
          couple: "https://cdn.example.com/custom-couple.webp",
          rsvp: "https://cdn.example.com/custom-rsvp.webp",
        },
      },
    });
    const partialMedia = resolveTemplateMedia("instawedding", partialData);
    expect(partialMedia.navThumbs).toEqual([
      "https://cdn.example.com/galeri-1.webp",
      "https://cdn.example.com/custom-couple.webp",
      "https://cdn.example.com/story-1.webp",
      "https://cdn.example.com/galeri-4.webp",
      "https://cdn.example.com/galeri-5.webp",
      "https://cdn.example.com/custom-rsvp.webp",
    ]);
  });

  it("sanitizes unsafe navThumbs URLs and falls back safely", () => {
    const unsafeData = createSampleData({
      meta: {
        title: "Unsafe",
        openingQuote: "",
        navThumbs: {
          saveDate: "javascript:alert(1)",
          couple: "http://insecure.example.com/couple.webp",
          story: "https://localhost/api/media/invitations/1/story.webp",
        },
      },
    });

    const media = resolveTemplateMedia("full-foto", unsafeData);
    expect(media.navThumbs[0]).toBe("https://cdn.example.com/galeri-1.webp");
    expect(media.navThumbs[1]).toBe("https://cdn.example.com/bride.webp");
    expect(media.navThumbs[2]).toBe("/api/media/invitations/1/story.webp");
  });
});

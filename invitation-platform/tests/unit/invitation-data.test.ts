import { describe, expect, it } from "vitest";
import { InvitationDataSchema } from "@/core/schemas/invitation";
import { buildSocialUrl } from "@/templates/shared/helpers";

function createValidInvitationData() {
  return {
    meta: {
      title: "The Wedding of Andi & Siti",
      openingQuote: "Dan di antara tanda-tanda kekuasaan-Nya...",
      coverImageUrl: "https://cdn.example.com/covers/andi-siti.webp",
      musicUrl: "https://cdn.example.com/audio/romantic.mp3",
    },
    couple: {
      groom: {
        fullName: "Andi Pratama, S.Kom",
        nickName: "Andi",
        parentsInfo: "Putra pertama dari Bapak Budi & Ibu Ani",
        instagram: "@andipratama",
        photoUrl: "https://cdn.example.com/couple/andi.webp",
      },
      bride: {
        fullName: "Siti Rahmawati, S.E",
        nickName: "Siti",
        parentsInfo: "Putri kedua dari Bapak Hendra & Ibu Dewi",
        instagram: "@sitirahma",
        photoUrl: "https://cdn.example.com/couple/siti.webp",
      },
    },
    events: [
      {
        title: "Akad Nikah",
        dateIso: "2026-12-20",
        startTime: "08:00 WIB",
        endTime: "10:00 WIB",
        venueName: "Masjid Agung",
        address: "Jl. Sudirman No. 1, Jakarta",
        mapsUrl: "https://maps.google.com/?q=-6.2,106.8",
      },
    ],
    gallery: [
      "https://cdn.example.com/gallery/1.webp",
      "https://cdn.example.com/gallery/2.webp",
    ],
    stories: [
      {
        year: "2022",
        title: "Pertama Bertemu",
        description: "Bertemu di acara kampus dan mulai berteman.",
        photoUrl: "https://cdn.example.com/story/2022.webp",
      },
    ],
    gifts: {
      enabled: true,
      accounts: [
        {
          bankOrWallet: "BCA",
          accountNumber: "1234567890",
          accountHolder: "Andi Pratama",
        },
      ],
      shippingAddress: "Jl. Melati No. 5, Jakarta Selatan",
    },
    settings: {
      rsvpEnabled: true,
      showWishes: true,
    },
  };
}

describe("InvitationDataSchema", () => {
  it("accepts a valid InvitationData payload and applies defaults", () => {
    const input = createValidInvitationData();
    const parsed = InvitationDataSchema.safeParse(input);

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.couple.groom.nickName).toBe("Andi");
      expect(parsed.data.settings.whatsappMessageTemplate).toContain("{guestName}");
    }
  });

  it("rejects javascript: and http:// URLs in mapsUrl, coverImageUrl, and gallery", () => {
    const jsMaps = createValidInvitationData();
    jsMaps.events[0].mapsUrl = "javascript:alert(1)";
    expect(InvitationDataSchema.safeParse(jsMaps).success).toBe(false);

    const httpCover = createValidInvitationData();
    httpCover.meta.coverImageUrl = "http://insecure.example.com/cover.jpg";
    expect(InvitationDataSchema.safeParse(httpCover).success).toBe(false);

    const httpGallery = createValidInvitationData();
    httpGallery.gallery = ["http://insecure.example.com/1.webp"];
    expect(InvitationDataSchema.safeParse(httpGallery).success).toBe(false);

    const dataUri = createValidInvitationData();
    dataUri.meta.coverImageUrl = "data:text/html,<script>alert(1)</script>";
    expect(InvitationDataSchema.safeParse(dataUri).success).toBe(false);
  });

  it("rejects gallery exceeding 25 photos and text exceeding max lengths", () => {
    const tooManyPhotos = createValidInvitationData();
    tooManyPhotos.gallery = Array.from(
      { length: 26 },
      (_, idx) => `https://cdn.example.com/gallery/${idx}.webp`,
    );
    expect(InvitationDataSchema.safeParse(tooManyPhotos).success).toBe(false);

    const longTitle = createValidInvitationData();
    longTitle.meta.title = "A".repeat(121);
    expect(InvitationDataSchema.safeParse(longTitle).success).toBe(false);

    const emptyEvents = createValidInvitationData();
    emptyEvents.events = [];
    expect(emptyEvents.events.length).toBe(0);
    expect(InvitationDataSchema.safeParse(emptyEvents).success).toBe(false);
  });

  it("validates optional themePreset and themeMode in settings", () => {
    const validPreset = {
      ...createValidInvitationData(),
      settings: {
        themePreset: "honey-amber",
        themeMode: "dark",
        rsvpEnabled: true,
        showWishes: true,
      },
    };
    const parsedValid = InvitationDataSchema.safeParse(validPreset);
    expect(parsedValid.success).toBe(true);
    if (parsedValid.success) {
      expect(parsedValid.data.settings.themePreset).toBe("honey-amber");
      expect(parsedValid.data.settings.themeMode).toBe("dark");
    }

    const invalidPreset = {
      ...createValidInvitationData(),
      settings: {
        themePreset: "unknown-theme",
        rsvpEnabled: true,
        showWishes: true,
      },
    };
    expect(InvitationDataSchema.safeParse(invalidPreset).success).toBe(false);
  });

  it("validates optional meta.navThumbs (accepts https://, allows omission, rejects http:// and javascript:)", () => {
    const withoutNavThumbs = createValidInvitationData();
    const parsedWithout = InvitationDataSchema.safeParse(withoutNavThumbs);
    expect(parsedWithout.success).toBe(true);
    if (parsedWithout.success) {
      expect(parsedWithout.data.meta.navThumbs).toBeUndefined();
    }

    const withAllNavThumbs = {
      ...createValidInvitationData(),
      meta: {
        ...createValidInvitationData().meta,
        navThumbs: {
          saveDate: "https://cdn.example.com/nav/save-date.webp",
          couple: "https://cdn.example.com/nav/couple.webp",
          story: "https://cdn.example.com/nav/story.webp",
          events: "https://cdn.example.com/nav/events.webp",
          gallery: "https://cdn.example.com/nav/gallery.webp",
          rsvp: "https://cdn.example.com/nav/rsvp.webp",
        },
      },
    };
    const parsedAll = InvitationDataSchema.safeParse(withAllNavThumbs);
    expect(parsedAll.success).toBe(true);
    if (parsedAll.success) {
      expect(parsedAll.data.meta.navThumbs?.saveDate).toBe(
        "https://cdn.example.com/nav/save-date.webp",
      );
      expect(parsedAll.data.meta.navThumbs?.rsvp).toBe(
        "https://cdn.example.com/nav/rsvp.webp",
      );
    }

    const partialNavThumbs = {
      ...createValidInvitationData(),
      meta: {
        ...createValidInvitationData().meta,
        navThumbs: {
          couple: "https://cdn.example.com/nav/only-couple.webp",
        },
      },
    };
    expect(InvitationDataSchema.safeParse(partialNavThumbs).success).toBe(true);

    const jsNavThumb = {
      ...createValidInvitationData(),
      meta: {
        ...createValidInvitationData().meta,
        navThumbs: {
          saveDate: "javascript:alert(1)",
        },
      },
    };
    expect(InvitationDataSchema.safeParse(jsNavThumb).success).toBe(false);

    const httpNavThumb = {
      ...createValidInvitationData(),
      meta: {
        ...createValidInvitationData().meta,
        navThumbs: {
          rsvp: "http://insecure.example.com/nav/rsvp.webp",
        },
      },
    };
    expect(InvitationDataSchema.safeParse(httpNavThumb).success).toBe(false);
  });

  it("accepts all 5 social media fields in PersonSchema and gifts.qrisImageUrl/qrisCaption", () => {
    const payload = createValidInvitationData();
    Object.assign(payload.couple.bride, {
      instagram: "@siti.official",
      threads: "@siti.threads",
      twitter: "@sitix",
      tiktok: "@sititiktok",
      facebook: "siti.rahmawati",
    });
    Object.assign(payload.gifts, {
      qrisImageUrl: "https://cdn.example.com/qris/andi-siti.webp",
      qrisCaption: "Andi & Siti Wedding",
    });

    const parsed = InvitationDataSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.couple.bride.threads).toBe("@siti.threads");
      expect(parsed.data.couple.bride.twitter).toBe("@sitix");
      expect(parsed.data.couple.bride.tiktok).toBe("@sititiktok");
      expect(parsed.data.couple.bride.facebook).toBe("siti.rahmawati");
      expect(parsed.data.gifts.qrisImageUrl).toBe(
        "https://cdn.example.com/qris/andi-siti.webp",
      );
      expect(parsed.data.gifts.qrisCaption).toBe("Andi & Siti Wedding");
    }

    const unsafeQris = createValidInvitationData();
    Object.assign(unsafeQris.gifts, {
      qrisImageUrl: "http://insecure.example.com/qris.png",
    });
    expect(InvitationDataSchema.safeParse(unsafeQris).success).toBe(false);

    const jsQris = createValidInvitationData();
    Object.assign(jsQris.gifts, {
      qrisImageUrl: "javascript:alert(1)",
    });
    expect(InvitationDataSchema.safeParse(jsQris).success).toBe(false);
  });
});

describe("buildSocialUrl", () => {
  it("builds official https:// URLs from handles and preserves valid https:// URLs", () => {
    expect(buildSocialUrl("instagram", "@andi")).toBe(
      "https://instagram.com/andi",
    );
    expect(buildSocialUrl("threads", "@andi.threads")).toBe(
      "https://www.threads.net/@andi.threads",
    );
    expect(buildSocialUrl("twitter", "andi_x")).toBe("https://x.com/andi_x");
    expect(buildSocialUrl("tiktok", "@andi.tt")).toBe(
      "https://www.tiktok.com/@andi.tt",
    );
    expect(buildSocialUrl("facebook", "andi.pratama")).toBe(
      "https://www.facebook.com/andi.pratama",
    );
    expect(
      buildSocialUrl("threads", "https://www.threads.net/@andi.threads"),
    ).toBe("https://www.threads.net/@andi.threads");
  });

  it("rejects javascript:, http:, data:, and protocol-relative URLs", () => {
    expect(buildSocialUrl("instagram", "javascript:alert(1)")).toBeNull();
    expect(buildSocialUrl("threads", "http://threads.net/@andi")).toBeNull();
    expect(buildSocialUrl("twitter", "data:text/html,hi")).toBeNull();
    expect(buildSocialUrl("tiktok", "//evil.example.com/tiktok")).toBeNull();
    expect(buildSocialUrl("facebook", "   ")).toBeNull();
  });
});

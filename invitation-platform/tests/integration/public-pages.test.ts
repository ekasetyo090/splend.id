import { experimental_AstroContainer as AstroContainer } from "astro/container";
import reactRenderer from "@astrojs/react/server.js";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb, invitations, orders, plans, users } from "@/db/client";
import { GET as publicPlansGet } from "@/pages/api/public/plans";
import { GET as publicTemplatesGet } from "@/pages/api/public/templates";
import DashboardLayout from "@/layouts/DashboardLayout.astro";
import DemoPage from "@/pages/demo/[template].astro";
import PreviewPage from "@/pages/dashboard/invitations/[id]/preview.astro";
import ShowcasePage from "@/pages/index.astro";
import LoginPage from "@/pages/login.astro";
import PrivacyPage from "@/pages/privacy.astro";
import PublicInvitationPage from "@/pages/u/[slug].astro";
import TermsPage from "@/pages/terms.astro";
import { TEMPLATE_IDS, TEMPLATE_REGISTRY } from "@/templates/registry";

async function seedInvitation(options: {
  id: string;
  userId: string;
  slug: string;
  templateId: string;
  status: "draft" | "published" | "expired" | "archived";
  expiresAt?: string | null;
  openingQuote?: string;
  themePreset?: "classic" | "honey-amber" | "oat-pearl";
  themeMode?: "light" | "dark";
  musicUrl?: string;
  navThumbs?: {
    saveDate?: string;
    couple?: string;
    story?: string;
    events?: string;
    gallery?: string;
    rsvp?: string;
  };
  brideSocials?: {
    instagram?: string;
    threads?: string;
    twitter?: string;
    tiktok?: string;
    facebook?: string;
  };
  qrisImageUrl?: string;
  qrisCaption?: string;
}) {
  const db = createDb(env.DB);
  const now = new Date().toISOString();
  const baseData = structuredClone(
    TEMPLATE_REGISTRY["the-wedding-times"].dummyData,
  );
  if (options.openingQuote !== undefined) {
    baseData.meta.openingQuote = options.openingQuote;
  }
  if (options.musicUrl !== undefined) {
    baseData.meta.musicUrl = options.musicUrl;
  }
  if (options.navThumbs !== undefined) {
    baseData.meta.navThumbs = options.navThumbs;
  }
  if (options.brideSocials !== undefined) {
    Object.assign(baseData.couple.bride, options.brideSocials);
  }
  if (options.qrisImageUrl !== undefined) {
    baseData.gifts.qrisImageUrl = options.qrisImageUrl;
  }
  if (options.qrisCaption !== undefined) {
    baseData.gifts.qrisCaption = options.qrisCaption;
  }
  if (options.themePreset !== undefined) {
    baseData.settings.themePreset = options.themePreset;
  }
  if (options.themeMode !== undefined) {
    baseData.settings.themeMode = options.themeMode;
  }

  await db.insert(invitations).values({
    id: options.id,
    userId: options.userId,
    templateId: options.templateId,
    planId: "plan-6m",
    slug: options.slug,
    status: options.status,
    dataJson: JSON.stringify(baseData),
    publishedAt: options.status === "draft" ? null : now,
    expiresAt: options.expiresAt ?? null,
    createdAt: now,
    updatedAt: now,
  });
}

describe("Demo & Public Invitation SSR Pages Integration", () => {
  const testUserId = "user-public-page-test";

  beforeEach(async () => {
    const db = createDb(env.DB);
    await db.delete(orders);
    await db.delete(invitations);
    await db.delete(users);
    await env.DB.prepare(
      "DELETE FROM plans WHERE id NOT IN ('plan-6m', 'plan-12m')",
    ).run();
    const now = new Date().toISOString();
    await db.insert(users).values({
      id: testUserId,
      email: "owner@example.com",
      name: "Owner Test",
      role: "client",
      authProvider: "email_password",
      createdAt: now,
      updatedAt: now,
    });
  });

  it("renders HTTP 200 with isolated CSS and couple/guest info for all 6 templates at /demo/[template]", async () => {
    const container = await AstroContainer.create();

    for (const templateId of TEMPLATE_IDS) {
      const def = TEMPLATE_REGISTRY[templateId];
      const request = new Request(
        `https://test.example.com/demo/${templateId}?to=Budi+%26+Keluarga`,
      );
      const response = await container.renderToResponse(DemoPage, {
        request,
        params: { template: templateId },
      });

      expect(response.status).toBe(200);
      const html = await response.text();

      expect(html).toContain(def.dummyData.couple.bride.nickName);
      expect(html).toContain(def.dummyData.couple.groom.nickName);
      expect(html).toContain("Budi &amp; Keluarga");
      expect(html).toContain(`/templates/${templateId}/css/`);
      expect(html).toContain('/templates/shared/runtime.js');
      expect(html).not.toContain("client-config.js");
      expect(html).not.toContain("/js/app.js");
      expect(html).not.toContain('id="bg-music"');
      expect(html).toContain('<meta property="og:title"');
      expect(html).toContain('<meta property="og:image"');
      expect(html).toContain('id="credit-branding"');
      expect(html).toContain("Crafted with ❤️ by");
      expect(html).toContain("Dear Cupid");
      expect(html).toContain("Digital Wedding Invitation &amp; Storyteller");
      expect(html).toContain('href="https://dearcupid.my.id"');
      expect(html).toContain("Buat Undangan Digital Anda");
      expect(html).not.toContain("domainku.id");
      expect(html).not.toMatch(/splend\.id/i);
    }

    const notFoundRes = await container.renderToResponse(DemoPage, {
      request: new Request("https://test.example.com/demo/non-existent"),
      params: { template: "non-existent" },
    });
    expect(notFoundRes.status).toBe(404);
  });

  it("returns 404 for draft invitations on /u/[slug]", async () => {
    await seedInvitation({
      id: "inv-draft-1",
      userId: testUserId,
      slug: "undangan-draft",
      templateId: "the-wedding-times",
      status: "draft",
    });

    const container = await AstroContainer.create();
    const response = await container.renderToResponse(PublicInvitationPage, {
      request: new Request("https://test.example.com/u/undangan-draft"),
      params: { slug: "undangan-draft" },
    });

    expect(response.status).toBe(404);
    const body = await response.text();
    expect(body).not.toContain("Pramarta Chyntia");
  });

  it("renders published invitation with OpenGraph tags and escapes XSS payloads on /u/[slug]", async () => {
    await seedInvitation({
      id: "inv-pub-1",
      userId: testUserId,
      slug: "chyntia-rian-2027",
      templateId: "boarding-pass",
      status: "published",
      expiresAt: "2099-01-01T00:00:00.000Z",
      openingQuote: 'Doa terbaik <script>alert("xss")</script>',
    });

    const container = await AstroContainer.create();
    const response = await container.renderToResponse(PublicInvitationPage, {
      request: new Request(
        "https://test.example.com/u/chyntia-rian-2027?to=%3Cscript%3Ealert(1)%3C%2Fscript%3E",
      ),
      params: { slug: "chyntia-rian-2027" },
    });

    expect(response.status).toBe(200);
    const html = await response.text();

    expect(html).toContain("Chyntia");
    expect(html).toContain("Rian");
    expect(html).toContain('<meta property="og:site_name" content="Dear Cupid"');
    expect(html).toContain('<meta property="og:title"');
    expect(html).toContain('<meta property="og:image"');
    expect(html).toContain("/templates/boarding-pass/css/");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("renders expired screen without private details for expired invitations on /u/[slug]", async () => {
    await seedInvitation({
      id: "inv-exp-1",
      userId: testUserId,
      slug: "undangan-kadaluarsa",
      templateId: "scrapbook-v2",
      status: "expired",
      expiresAt: "2020-01-01T00:00:00.000Z",
    });

    const container = await AstroContainer.create();
    const response = await container.renderToResponse(PublicInvitationPage, {
      request: new Request("https://test.example.com/u/undangan-kadaluarsa"),
      params: { slug: "undangan-kadaluarsa" },
    });

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('class="expired-page"');
    expect(html).toContain("Masa Aktif Undangan Telah Berakhir");
    expect(html).not.toContain("rsvp-form");
    expect(html).not.toContain("Pramarta Chyntia");

    // Also treat published invitations whose expiresAt is already in the past as expired
    await seedInvitation({
      id: "inv-exp-date-1",
      userId: testUserId,
      slug: "undangan-lewat-tanggal",
      templateId: "full-foto",
      status: "published",
      expiresAt: "2020-01-01T00:00:00.000Z",
    });
    const expByDateRes = await container.renderToResponse(PublicInvitationPage, {
      request: new Request("https://test.example.com/u/undangan-lewat-tanggal"),
      params: { slug: "undangan-lewat-tanggal" },
    });
    expect(expByDateRes.status).toBe(200);
    expect(await expByDateRes.text()).toContain(
      "Masa Aktif Undangan Telah Berakhir",
    );

    // Archived invitations return 404
    await seedInvitation({
      id: "inv-arch-1",
      userId: testUserId,
      slug: "undangan-arsip",
      templateId: "instawedding",
      status: "archived",
    });
    const archivedRes = await container.renderToResponse(PublicInvitationPage, {
      request: new Request("https://test.example.com/u/undangan-arsip"),
      params: { slug: "undangan-arsip" },
    });
    expect(archivedRes.status).toBe(404);
  });

  it("returns 404 when slug does not exist", async () => {
    const container = await AstroContainer.create();
    const response = await container.renderToResponse(PublicInvitationPage, {
      request: new Request("https://test.example.com/u/tidak-ditemukan"),
      params: { slug: "tidak-ditemukan" },
    });
    expect(response.status).toBe(404);
  });

  it("renders Showcase / with all templates, Live Demo links, and 6/12 month plans, plus public catalog APIs", async () => {
    const container = await AstroContainer.create();
    const showcaseRes = await container.renderToResponse(ShowcasePage, {
      request: new Request("https://test.example.com/"),
      locals: { user: null } as App.Locals,
    });
    expect(showcaseRes.status).toBe(200);
    const html = await showcaseRes.text();

    for (const templateId of TEMPLATE_IDS) {
      expect(html).toContain(`/demo/${templateId}`);
      expect(html).toContain(`/dashboard?template=${templateId}`);
    }
    expect(html).toContain("Paket 6 Bulan");
    expect(html).toContain("Paket 12 Bulan");
    expect(html).toContain("99.000");
    expect(html).toContain("149.000");

    // Regression guard: no internal/vendor jargon or old brand exposed on public landing page
    expect(html).not.toMatch(
      /\b(Cloudflare|Workers|D1|R2|Tripay|Fintar|Turnstile|Resend|WebP|Vogue)\b/i,
    );
    expect(html).not.toMatch(/splend\.id/i);
    expect(html).not.toContain("?to=Nama+Tamu");
    expect(html).not.toContain("?to=...");
    expect(html).toContain("Pilihan Tema Warna");
    expect(html).toContain("Koleksi Desain &amp; Pilihan Warna");
    expect(html).toContain("Galeri Foto &amp; Amplop Digital");
    expect(html).toContain("METODE PEMBAYARAN OTOMATIS &amp; INSTAN");
    expect(html).toContain("SPECIAL EDITION");
    expect(html).toContain("Platform Undangan Pernikahan Digital.");
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');

    // FAQ & Hubungi Admin section checks
    expect(html).toContain('href="#faq"');
    expect(html).toContain('id="faq"');
    expect(html).toContain("Pertanyaan yang");
    expect(html).toContain("Sering Diajukan");
    expect(html).toContain("Co-Branding");
    expect(html).toContain('id="hubungi-admin"');
    expect(html).toContain("Masih Punya Pertanyaan?");
    expect(html).toContain("Hubungi Admin");
    expect(html).toContain("mailto:halo@dearcupid.my.id");

    // DashboardLayout renders Hubungi Admin & FAQ links cleanly without vendor leaks
    const dashboardLayoutRes = await container.renderToResponse(DashboardLayout, {
      request: new Request("https://test.example.com/dashboard"),
      props: {
        title: "Dashboard — Dear Cupid",
        user: {
          id: testUserId,
          email: "owner@example.com",
          name: "Owner Test",
          role: "client",
          authProvider: "email_password",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    });
    expect(dashboardLayoutRes.status).toBe(200);
    const dashboardHtml = await dashboardLayoutRes.text();
    expect(dashboardHtml).toContain("Hubungi Admin");
    expect(dashboardHtml).toContain("mailto:halo@dearcupid.my.id");
    expect(dashboardHtml).not.toMatch(/splend\.id/i);
    expect(dashboardHtml).not.toMatch(
      /\b(Cloudflare|Workers|D1|R2|Tripay|Fintar|Turnstile|Resend|WebP|Vogue)\b/i,
    );

    const tplApiRes = await publicTemplatesGet({
      request: new Request("https://test.example.com/api/public/templates"),
    } as never);
    expect(tplApiRes.status).toBe(200);
    const tplBody = (await tplApiRes.json()) as {
      ok: boolean;
      data: { templates: Array<{ id: string }> };
    };
    expect(tplBody.ok).toBe(true);
    expect(tplBody.data.templates.length).toBeGreaterThanOrEqual(6);

    const planApiRes = await publicPlansGet({
      request: new Request("https://test.example.com/api/public/plans"),
    } as never);
    expect(planApiRes.status).toBe(200);
    const planBody = (await planApiRes.json()) as {
      ok: boolean;
      data: {
        plans: Array<{
          id: string;
          durationMonths: number;
          isMostPopular: boolean;
        }>;
      };
    };
    expect(planBody.ok).toBe(true);
    expect(planBody.data.plans.map((p) => p.id)).toEqual([
      "plan-6m",
      "plan-12m",
    ]);
    // With 0 paid orders, NO plan has PALING POPULER badge
    expect(planBody.data.plans.every((p) => p.isMostPopular === false)).toBe(
      true,
    );
    expect(html).not.toContain("PALING POPULER");
  });

  it("dynamically marks the top-selling paid plan as PALING POPULER and renders newly added plans on / and /api/public/plans", async () => {
    const db = createDb(env.DB);
    const now = new Date().toISOString();

    await db.insert(plans).values({
      id: "plan-3m",
      name: "Paket 3 Bulan",
      priceIdr: 59000,
      originalPriceIdr: 79000,
      promoLabel: "HEMAT",
      durationMonths: 3,
      maxPhotos: 8,
      allowCustomMusic: 0,
      isActive: 1,
    });

    await seedInvitation({
      id: "inv-popular-test-1",
      userId: testUserId,
      slug: "popular-test-slug-1",
      templateId: "the-wedding-times",
      status: "published",
      expiresAt: "2027-12-01T00:00:00.000Z",
    });

    // 2 paid orders on plan-6m, 1 pending order on plan-12m, 1 paid order on plan-3m
    await db.insert(orders).values([
      {
        id: "ord-pop-1",
        orderCode: "INV-POP-1",
        userId: testUserId,
        invitationId: "inv-popular-test-1",
        planId: "plan-6m",
        orderType: "activation",
        amountIdr: 99000,
        promoCode: null,
        discountIdr: 0,
        paymentGateway: "mock",
        paymentMethod: "QRIS",
        status: "paid",
        gatewayRef: "G1",
        checkoutUrl: null,
        paidAt: now,
        rawWebhookJson: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "ord-pop-2",
        orderCode: "INV-POP-2",
        userId: testUserId,
        invitationId: "inv-popular-test-1",
        planId: "plan-6m",
        orderType: "renewal",
        amountIdr: 99000,
        promoCode: null,
        discountIdr: 0,
        paymentGateway: "mock",
        paymentMethod: "QRIS",
        status: "paid",
        gatewayRef: "G2",
        checkoutUrl: null,
        paidAt: now,
        rawWebhookJson: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "ord-pop-3",
        orderCode: "INV-POP-3",
        userId: testUserId,
        invitationId: "inv-popular-test-1",
        planId: "plan-3m",
        orderType: "activation",
        amountIdr: 59000,
        promoCode: null,
        discountIdr: 0,
        paymentGateway: "mock",
        paymentMethod: "QRIS",
        status: "paid",
        gatewayRef: "G3",
        checkoutUrl: null,
        paidAt: now,
        rawWebhookJson: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "ord-pop-4",
        orderCode: "INV-POP-4",
        userId: testUserId,
        invitationId: "inv-popular-test-1",
        planId: "plan-12m",
        orderType: "activation",
        amountIdr: 149000,
        promoCode: null,
        discountIdr: 0,
        paymentGateway: "mock",
        paymentMethod: "QRIS",
        status: "pending",
        gatewayRef: "G4",
        checkoutUrl: null,
        paidAt: null,
        rawWebhookJson: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const planApiRes = await publicPlansGet({
      request: new Request("https://test.example.com/api/public/plans"),
    } as never);
    expect(planApiRes.status).toBe(200);
    const planBody = (await planApiRes.json()) as {
      data: {
        plans: Array<{
          id: string;
          isMostPopular: boolean;
          paidOrderCount?: number;
        }>;
      };
    };
    expect(planBody.data.plans.map((p) => p.id)).toEqual([
      "plan-3m",
      "plan-6m",
      "plan-12m",
    ]);
    expect(
      planBody.data.plans.find((p) => p.id === "plan-6m")?.isMostPopular,
    ).toBe(true);
    expect(
      planBody.data.plans.find((p) => p.id === "plan-12m")?.isMostPopular,
    ).toBe(false);
    // Do not leak raw paid order counts to public API
    expect(planBody.data.plans[0]?.paidOrderCount).toBeUndefined();

    const container = await AstroContainer.create();
    const showcaseRes = await container.renderToResponse(ShowcasePage, {
      request: new Request("https://test.example.com/"),
      locals: { user: null } as App.Locals,
    });
    expect(showcaseRes.status).toBe(200);
    const html = await showcaseRes.text();
    expect(html).toContain("Paket 3 Bulan");
    expect(html).toContain("md:grid-cols-3");
    expect(html).toContain('data-plan-popular-badge="plan-6m"');
    expect(html).not.toContain('data-plan-popular-badge="plan-12m"');
    expect(html).toContain("PALING POPULER");
  });

  it("renders themePreset, themeMode, and musicUrl from D1 data without legacy client-config.js", async () => {
    await seedInvitation({
      id: "inv-theme-music-1",
      userId: testUserId,
      slug: "tema-dan-musik-d1",
      templateId: "scrapbook-v2",
      status: "published",
      expiresAt: "2099-01-01T00:00:00.000Z",
      themePreset: "honey-amber",
      themeMode: "dark",
      musicUrl: "https://cdn.example.com/audio/wedding-song.mp3",
    });

    const container = await AstroContainer.create();
    const response = await container.renderToResponse(PublicInvitationPage, {
      request: new Request("https://test.example.com/u/tema-dan-musik-d1"),
      params: { slug: "tema-dan-musik-d1" },
    });

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('data-color-theme="honey-amber"');
    expect(html).toContain('data-default-theme="honey-amber"');
    expect(html).toContain('data-default-mode="dark"');
    expect(html).toContain('id="bg-music"');
    expect(html).toContain("https://cdn.example.com/audio/wedding-song.mp3");
    expect(html).toContain('id="btn-music-toggle"');
    expect(html).not.toContain("client-config.js");
    expect(html).not.toContain("/js/app.js");
  });

  it("renders full-foto at /u/[slug] with two-layer hero and without ExpiredInvitation body styles leaking", async () => {
    await seedInvitation({
      id: "inv-full-foto-live-1",
      userId: testUserId,
      slug: "hana-fajar-live",
      templateId: "full-foto",
      status: "published",
      expiresAt: "2099-01-01T00:00:00.000Z",
    });

    const container = await AstroContainer.create();
    const response = await container.renderToResponse(PublicInvitationPage, {
      request: new Request("https://test.example.com/u/hana-fajar-live"),
      params: { slug: "hana-fajar-live" },
    });

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('id="hero-full-bg"');
    expect(html).toContain('id="profile-avatar"');
    expect(html).toContain('class="hero-full-img"');
    expect(html).toContain('class="hero-full-scrim"');
    expect(html).not.toContain("expired-page");
    expect(html).not.toContain("place-items: center");
  });

  it("supports embedMode and openContent on authenticated preview endpoint for draft invitations", async () => {
    await seedInvitation({
      id: "inv-preview-mode-1",
      userId: testUserId,
      slug: "preview-mode-test",
      templateId: "full-foto",
      status: "draft",
    });

    const container = await AstroContainer.create();
    const ownerLocals = {
      user: {
        id: testUserId,
        email: "owner@example.com",
        name: "Owner Test",
        role: "client",
        authProvider: "email_password",
      },
    } as App.Locals;

    const standaloneRes = await container.renderToResponse(PreviewPage, {
      request: new Request(
        "https://test.example.com/dashboard/invitations/inv-preview-mode-1/preview",
      ),
      params: { id: "inv-preview-mode-1" },
      locals: ownerLocals,
    });
    expect(standaloneRes.status).toBe(200);
    const standaloneHtml = await standaloneRes.text();
    expect(standaloneHtml).toContain(
      "Dear Cupid • DRAFT PREVIEW — BELUM DIPUBLIKASIKAN",
    );
    expect(standaloneHtml).toContain('id="cover-overlay" class="cover-overlay"');
    expect(standaloneHtml).toContain("THE LOOKBOOK");
    expect(standaloneHtml).toContain("SPECIAL EDITION");
    expect(standaloneHtml).toContain('class="cover-photo-full"');
    expect(standaloneHtml).toContain('id="main-app" class="app-shell hidden"');

    const embedRes = await container.renderToResponse(PreviewPage, {
      request: new Request(
        "https://test.example.com/dashboard/invitations/inv-preview-mode-1/preview",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            templateId: "full-foto",
            embedMode: true,
            openContent: true,
            focusSection: "events-section",
          }),
        },
      ),
      params: { id: "inv-preview-mode-1" },
      locals: ownerLocals,
    });
    expect(embedRes.status).toBe(200);
    const embedHtml = await embedRes.text();
    expect(embedHtml).not.toContain(
      'aria-label="Dear Cupid • DRAFT PREVIEW — BELUM DIPUBLIKASIKAN"',
    );
    expect(embedHtml).toContain("BELUM DIPUBLIKASIKAN");
    expect(embedHtml).toContain(
      'id="cover-overlay" class="cover-overlay hidden"',
    );
    expect(embedHtml).toContain('id="cover-couple-name"');
    expect(embedHtml).toContain('id="main-app" class="app-shell"');
    expect(embedHtml).toContain('data-focus-section="events-section"');
    expect(embedHtml).toContain('href="https://dearcupid.my.id"');
  });

  it("renders custom meta.navThumbs on full-foto and instawedding templates", async () => {
    const customNavThumbs = {
      saveDate: "https://cdn.example.com/nav/1-save-date.webp",
      couple: "https://cdn.example.com/nav/2-couple.webp",
      story: "https://cdn.example.com/nav/3-story.webp",
      events: "https://cdn.example.com/nav/4-events.webp",
      gallery: "https://cdn.example.com/nav/5-gallery.webp",
      rsvp: "https://cdn.example.com/nav/6-rsvp.webp",
    };

    await seedInvitation({
      id: "inv-nav-full-foto",
      userId: testUserId,
      slug: "nav-full-foto",
      templateId: "full-foto",
      status: "published",
      expiresAt: "2099-01-01T00:00:00.000Z",
      navThumbs: customNavThumbs,
    });

    await seedInvitation({
      id: "inv-nav-instawedding",
      userId: testUserId,
      slug: "nav-instawedding",
      templateId: "instawedding",
      status: "published",
      expiresAt: "2099-01-01T00:00:00.000Z",
      navThumbs: customNavThumbs,
    });

    const container = await AstroContainer.create();

    for (const slug of ["nav-full-foto", "nav-instawedding"]) {
      const response = await container.renderToResponse(PublicInvitationPage, {
        request: new Request(`https://test.example.com/u/${slug}`),
        params: { slug },
      });
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain(
        'id="story-thumb-1" src="https://cdn.example.com/nav/1-save-date.webp"',
      );
      expect(html).toContain(
        'id="story-thumb-2" src="https://cdn.example.com/nav/2-couple.webp"',
      );
      expect(html).toContain(
        'id="story-thumb-3" src="https://cdn.example.com/nav/3-story.webp"',
      );
      expect(html).toContain(
        'id="story-thumb-4" src="https://cdn.example.com/nav/4-events.webp"',
      );
      expect(html).toContain(
        'id="story-thumb-5" src="https://cdn.example.com/nav/5-gallery.webp"',
      );
      expect(html).toContain(
        'id="story-thumb-6" src="https://cdn.example.com/nav/6-rsvp.webp"',
      );
    }
  });

  it("renders all 5 enlarged social media icons and QRIS image block across all 6 templates", async () => {
    const container = await AstroContainer.create();
    const qrisUrl = "https://cdn.example.com/qris/couple-qr.webp";

    for (const templateId of TEMPLATE_IDS) {
      const slug = `social-qris-${templateId}`;
      await seedInvitation({
        id: `inv-${slug}`,
        userId: testUserId,
        slug,
        templateId,
        status: "published",
        expiresAt: "2099-01-01T00:00:00.000Z",
        brideSocials: {
          instagram: "@bride.ig",
          threads: "@bride.threads",
          twitter: "@bride_x",
          tiktok: "@bride.tt",
          facebook: "bride.fb",
        },
        qrisImageUrl: qrisUrl,
        qrisCaption: "Mempelai QRIS",
      });

      const response = await container.renderToResponse(PublicInvitationPage, {
        request: new Request(`https://test.example.com/u/${slug}`),
        params: { slug },
      });
      expect(response.status).toBe(200);
      const html = await response.text();

      expect(html).toContain('href="https://instagram.com/bride.ig"');
      expect(html).toContain('href="https://www.threads.net/@bride.threads"');
      expect(html).toContain('href="https://x.com/bride_x"');
      expect(html).toContain('href="https://www.tiktok.com/@bride.tt"');
      expect(html).toContain('href="https://www.facebook.com/bride.fb"');
      expect(html).toContain('width="20" height="20"');

      expect(html).toContain('id="gift-qris"');
      expect(html).toContain(`src="${qrisUrl}"`);
      expect(html).toContain("a.n. Mempelai QRIS");
      expect(html).toContain("Unduh QRIS");
      expect(html).not.toContain(`data-copy-text="${qrisUrl}"`);
    }
  });

  it("renders escaped co-branding partner footer across templates for partner accounts while preserving standard footer for regular clients", async () => {
    const db = createDb(env.DB);
    const container = await AstroContainer.create();
    const now = new Date().toISOString();
    const partnerUserId = "user-partner-cobrand-test";
    const partnerNamePayload = 'Studio Rina <script>alert("xss")</script>';

    await db.insert(users).values({
      id: partnerUserId,
      email: "partner@example.com",
      name: "Partner WO",
      role: "client",
      authProvider: "email_password",
      partnerName: partnerNamePayload,
      partnerUrl: "https://studio-rina.example.com",
      createdAt: now,
      updatedAt: now,
    });

    for (const templateId of ["the-wedding-times", "full-foto"] as const) {
      const partnerSlug = `partner-cobrand-${templateId}`;
      await seedInvitation({
        id: `inv-${partnerSlug}`,
        userId: partnerUserId,
        slug: partnerSlug,
        templateId,
        status: "published",
        expiresAt: "2099-01-01T00:00:00.000Z",
      });

      const partnerRes = await container.renderToResponse(PublicInvitationPage, {
        request: new Request(`https://test.example.com/u/${partnerSlug}`),
        params: { slug: partnerSlug },
      });
      expect(partnerRes.status).toBe(200);
      const partnerHtml = await partnerRes.text();

      expect(partnerHtml).toContain("Dipersembahkan oleh");
      expect(partnerHtml).toContain("Studio Rina &lt;script&gt;");
      expect(partnerHtml).not.toContain(partnerNamePayload);
      expect(partnerHtml).toContain('href="https://studio-rina.example.com/"');
      expect(partnerHtml).toContain("Powered by");
      expect(partnerHtml).toContain("Dear Cupid");
      expect(partnerHtml).toContain('href="https://dearcupid.my.id"');

      const clientSlug = `client-standard-${templateId}`;
      await seedInvitation({
        id: `inv-${clientSlug}`,
        userId: testUserId,
        slug: clientSlug,
        templateId,
        status: "published",
        expiresAt: "2099-01-01T00:00:00.000Z",
      });

      const clientRes = await container.renderToResponse(PublicInvitationPage, {
        request: new Request(`https://test.example.com/u/${clientSlug}`),
        params: { slug: clientSlug },
      });
      expect(clientRes.status).toBe(200);
      const clientHtml = await clientRes.text();

      expect(clientHtml).toContain("Dear Cupid");
      expect(clientHtml).toContain('href="https://dearcupid.my.id"');
      expect(clientHtml).not.toContain("Dipersembahkan oleh");
      expect(clientHtml).not.toContain("data-partner-name");
    }
  });

  it("renders /privacy, /terms, and /login legal links cleanly without internal vendor leaks or old brand references", async () => {
    const container = await AstroContainer.create();
    container.addServerRenderer({
      name: "@astrojs/react",
      renderer: reactRenderer,
    });

    const privacyRes = await container.renderToResponse(PrivacyPage, {
      request: new Request("https://test.example.com/privacy"),
    });
    expect(privacyRes.status).toBe(200);
    const privacyHtml = await privacyRes.text();
    expect(privacyHtml).toContain("Kebijakan Privasi");
    expect(privacyHtml).toContain("Dear Cupid");
    expect(privacyHtml).toContain("https://dearcupid.my.id");
    expect(privacyHtml).toContain("halo@dearcupid.my.id");
    expect(privacyHtml).toContain('href="/terms"');
    expect(privacyHtml).not.toMatch(/splend\.id/i);
    expect(privacyHtml).not.toMatch(
      /\b(Cloudflare|Workers|D1|R2|Tripay|Fintar|Turnstile|Resend|WebP|Vogue)\b/i,
    );

    const termsRes = await container.renderToResponse(TermsPage, {
      request: new Request("https://test.example.com/terms"),
    });
    expect(termsRes.status).toBe(200);
    const termsHtml = await termsRes.text();
    expect(termsHtml).toContain("Syarat &amp; Ketentuan");
    expect(termsHtml).toContain("Dear Cupid");
    expect(termsHtml).toContain("https://dearcupid.my.id");
    expect(termsHtml).toMatch(/sejak\s+(tanggal\s+undangan\s+diaktifkan|aktivasi)/i);
    expect(termsHtml).toContain('href="/privacy"');
    expect(termsHtml).not.toMatch(/splend\.id/i);
    expect(termsHtml).not.toMatch(
      /\b(Cloudflare|Workers|D1|R2|Tripay|Fintar|Turnstile|Resend|WebP|Vogue)\b/i,
    );

    const loginRes = await container.renderToResponse(LoginPage, {
      request: new Request("https://test.example.com/login"),
    });
    expect(loginRes.status).toBe(200);
    const loginHtml = await loginRes.text();
    expect(loginHtml).toContain("Dear Cupid");
    expect(loginHtml).toContain('href="/privacy"');
    expect(loginHtml).toContain('href="/terms"');
    expect(loginHtml).not.toMatch(/splend\.id/i);
  });
});

import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb, invitations, users } from "@/db/client";
import { GET as publicPlansGet } from "@/pages/api/public/plans";
import { GET as publicTemplatesGet } from "@/pages/api/public/templates";
import DemoPage from "@/pages/demo/[template].astro";
import ShowcasePage from "@/pages/index.astro";
import PublicInvitationPage from "@/pages/u/[slug].astro";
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
    await db.delete(invitations);
    await db.delete(users);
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
    expect(html).toContain('<meta property="og:site_name" content="splend.id"');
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
      data: { plans: Array<{ id: string; durationMonths: number }> };
    };
    expect(planBody.ok).toBe(true);
    expect(planBody.data.plans.map((p) => p.id)).toEqual([
      "plan-6m",
      "plan-12m",
    ]);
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
});

import type { APIContext } from "astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  authOtps,
  createDb,
  guests,
  invitations,
  rsvps,
  sessions,
  users,
} from "@/db/client";
import { POST as requestOtpPost } from "@/pages/api/auth/request-otp";
import { POST as verifyOtpPost } from "@/pages/api/auth/verify-otp";
import { POST as createInvitationPost } from "@/pages/api/dashboard/invitations/index";
import {
  GET as listGuestsGet,
  POST as createGuestsPost,
} from "@/pages/api/dashboard/invitations/[id]/guests/index";
import { PATCH as patchGuestPatch } from "@/pages/api/dashboard/invitations/[id]/guests/[guestId]";
import { GET as dashboardRsvpsGet } from "@/pages/api/dashboard/invitations/[id]/rsvps/index";
import { PATCH as moderateRsvpPatch } from "@/pages/api/dashboard/invitations/[id]/rsvps/[rsvpId]";
import { POST as publicRsvpPost } from "@/pages/api/public/invitations/[slug]/rsvp";
import { GET as publicRsvpsGet } from "@/pages/api/public/invitations/[slug]/rsvps";
import PublicInvitationPage from "@/pages/u/[slug].astro";
import { SESSION_COOKIE_NAME } from "@/services/auth/cookies";
import {
  clearMockEmailOutbox,
  getLatestMockEmailFor,
} from "@/services/email/mock.provider";

function createTestContext(
  request: Request,
  params: Record<string, string> = {},
): APIContext {
  const url = new URL(request.url);
  return {
    request,
    url,
    locals: { user: null } as App.Locals,
    params,
    props: {},
    redirect(path: string, status = 302) {
      return new Response(null, {
        status,
        headers: { Location: path },
      });
    },
  } as unknown as APIContext;
}

async function loginOwner(email = "rsvp-owner@example.com"): Promise<string> {
  await requestOtpPost(
    createTestContext(
      new Request("https://test.example.com/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, turnstileToken: "valid-mock-token" }),
      }),
    ),
  );
  const code = getLatestMockEmailFor(email)?.text?.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error("OTP not found");

  const res = await verifyOtpPost(
    createTestContext(
      new Request("https://test.example.com/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, name: "RSVP Owner" }),
      }),
    ),
  );
  const cookiePair =
    (res.headers.get("Set-Cookie") ?? "").split(";")[0]?.trim() ?? "";
  if (!cookiePair.startsWith(`${SESSION_COOKIE_NAME}=`)) {
    throw new Error("Missing session cookie");
  }
  return cookiePair;
}

describe("Public RSVP, Anti-XSS, Turnstile, Guest WhatsApp & Moderation Integration", () => {
  let cookie = "";
  let invitationId = "";
  const slug = "rsvp-chyntia-rian";

  beforeEach(async () => {
    clearMockEmailOutbox();
    const db = createDb(env.DB);
    await db.delete(rsvps);
    await db.delete(guests);
    await db.delete(invitations);
    await db.delete(sessions);
    await db.delete(authOtps);
    await db.delete(users);

    cookie = await loginOwner();
    const res = await createInvitationPost(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookie },
          body: JSON.stringify({
            templateId: "the-wedding-times",
            slug,
          }),
        }),
      ),
    );
    const body = (await res.json()) as {
      data: { invitation: { id: string } };
    };
    invitationId = body.data.invitation.id;
  });

  it("blocks public RSVP & SSR page while invitation is draft, and rejects expired invitations", async () => {
    const container = await AstroContainer.create();

    // Draft -> /u/[slug] returns 404
    const draftPageRes = await container.renderToResponse(PublicInvitationPage, {
      request: new Request(`https://test.example.com/u/${slug}`),
      params: { slug },
    });
    expect(draftPageRes.status).toBe(404);

    // Draft -> POST rsvp returns 404
    const draftRsvpRes = await publicRsvpPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/public/invitations/${slug}/rsvp`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              guestName: "Budi",
              attendance: "hadir",
              guestCount: 2,
              message: "Selamat!",
              turnstileToken: "valid-mock-token",
            }),
          },
        ),
        { slug },
      ),
    );
    expect(draftRsvpRes.status).toBe(404);

    // Expired -> /u/[slug] shows expired page and POST rsvp returns 410
    const db = createDb(env.DB);
    await db
      .update(invitations)
      .set({
        status: "expired",
        expiresAt: "2020-01-01T00:00:00.000Z",
      })
      .where(eq(invitations.id, invitationId));

    const expiredPageRes = await container.renderToResponse(
      PublicInvitationPage,
      {
        request: new Request(`https://test.example.com/u/${slug}`),
        params: { slug },
      },
    );
    expect(expiredPageRes.status).toBe(200);
    expect(await expiredPageRes.text()).toContain(
      "Masa Aktif Undangan Telah Berakhir",
    );

    const expiredRsvpRes = await publicRsvpPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/public/invitations/${slug}/rsvp`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              guestName: "Budi",
              attendance: "hadir",
              guestCount: 1,
              message: "Selamat!",
              turnstileToken: "valid-mock-token",
            }),
          },
        ),
        { slug },
      ),
    );
    expect(expiredRsvpRes.status).toBe(410);
  });

  it("enforces Turnstile, escapes XSS payloads in SSR HTML, supports moderation and CSV export", async () => {
    const db = createDb(env.DB);
    await db
      .update(invitations)
      .set({
        status: "published",
        publishedAt: new Date().toISOString(),
        expiresAt: "2099-01-01T00:00:00.000Z",
      })
      .where(eq(invitations.id, invitationId));

    // 1. Missing or invalid Turnstile token -> rejected (400 / 403)
    const missingTokenRes = await publicRsvpPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/public/invitations/${slug}/rsvp`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              guestName: "Bot",
              attendance: "hadir",
              guestCount: 1,
              message: "Spam",
            }),
          },
        ),
        { slug },
      ),
    );
    expect(missingTokenRes.status).toBe(400);

    const badTokenRes = await publicRsvpPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/public/invitations/${slug}/rsvp`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              guestName: "Bot",
              attendance: "hadir",
              guestCount: 1,
              message: "Spam",
              turnstileToken: "invalid-turnstile-token",
            }),
          },
        ),
        { slug },
      ),
    );
    expect(badTokenRes.status).toBe(403);

    // 2. Submit RSVP with XSS payload + formula-like name
    const xssRes = await publicRsvpPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/public/invitations/${slug}/rsvp`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              guestName: "=cmd|'/C calc'!A0",
              attendance: "hadir",
              guestCount: 3,
              message: 'Semoga bahagia <script>alert(1)</script><img src=x onerror=alert(2)>',
              turnstileToken: "valid-mock-token",
            }),
          },
        ),
        { slug },
      ),
    );
    expect(xssRes.status).toBe(201);
    const xssBody = (await xssRes.json()) as {
      data: { rsvp: { id: string } };
    };
    const rsvpId = xssBody.data.rsvp.id;

    // 3. SSR /u/[slug] renders escaped wish and never emits raw <script> or <img> tag
    const container = await AstroContainer.create();
    const pubPageRes = await container.renderToResponse(PublicInvitationPage, {
      request: new Request(`https://test.example.com/u/${slug}`),
      params: { slug },
    });
    expect(pubPageRes.status).toBe(200);
    const html = await pubPageRes.text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img src=x onerror=alert(2)>");
    expect(html).not.toContain("script.google.com");
    expect(html).not.toContain("rsvp-handler");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain(`data-slug="${slug}"`);
    expect(html).toContain('data-preview="false"');
    expect(html).toContain('id="rsvp-turnstile"');
    expect(html).toContain("Chyntia");
    expect(html).toContain('<meta property="og:title"');
    expect(html).toContain('<meta property="og:image"');

    // 4. Dashboard CSV export neutralizes formula injection
    const csvRes = await dashboardRsvpsGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/rsvps?format=csv`,
          { headers: { Cookie: cookie } },
        ),
        { id: invitationId },
      ),
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("Content-Type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain('"\'=cmd|');

    // 5. Moderate (hide) RSVP -> excluded from public list and SSR page
    const modRes = await moderateRsvpPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/rsvps/${rsvpId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify({ isHidden: true }),
          },
        ),
        { id: invitationId, rsvpId },
      ),
    );
    expect(modRes.status).toBe(200);

    const publicListRes = await publicRsvpsGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/public/invitations/${slug}/rsvps`,
        ),
        { slug },
      ),
    );
    expect(publicListRes.status).toBe(200);
    const publicListBody = (await publicListRes.json()) as {
      data: { rsvps: Array<{ id: string }> };
    };
    expect(publicListBody.data.rsvps).toHaveLength(0);

    const afterHidePageRes = await container.renderToResponse(
      PublicInvitationPage,
      {
        request: new Request(`https://test.example.com/u/${slug}`),
        params: { slug },
      },
    );
    expect(await afterHidePageRes.text()).not.toContain("Semoga bahagia");
  });

  it("manages guests CRUD with personal ?to=... links and WhatsApp share URLs", async () => {
    const bulkRes = await createGuestsPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/guests`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify({
              guests: [
                {
                  name: "Budi & Keluarga",
                  phone: "0812-3456-7890",
                  groupLabel: "Kantor",
                },
                {
                  name: "Sari Dewi",
                  phone: null,
                  groupLabel: "Keluarga",
                },
              ],
            }),
          },
        ),
        { id: invitationId },
      ),
    );
    expect(bulkRes.status).toBe(201);

    const listRes = await listGuestsGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/guests`,
          { headers: { Cookie: cookie } },
        ),
        { id: invitationId },
      ),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: {
        guests: Array<{
          id: string;
          name: string;
          phone: string | null;
          isSent: boolean;
          personalLink: string;
          whatsappShareUrl: string;
        }>;
      };
    };

    const budi = listBody.data.guests.find((g) => g.name === "Budi & Keluarga");
    expect(budi).toBeDefined();
    expect(budi?.phone).toBe("6281234567890");
    expect(budi?.personalLink).toBe(
      `https://test.example.com/u/${slug}?to=Budi%20%26%20Keluarga`,
    );
    expect(budi?.whatsappShareUrl).toContain("https://wa.me/6281234567890?text=");
    expect(budi?.isSent).toBe(false);

    // Mark isSent = true
    const patchRes = await patchGuestPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/guests/${budi!.id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify({ isSent: true }),
          },
        ),
        { id: invitationId, guestId: budi!.id },
      ),
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      data: { guest: { isSent: boolean } };
    };
    expect(patchBody.data.guest.isSent).toBe(true);
  });
});

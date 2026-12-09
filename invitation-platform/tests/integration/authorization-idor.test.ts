import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  authOtps,
  createDb,
  guests,
  invitations,
  mediaAssets,
  rsvps,
  sessions,
  users,
} from "@/db/client";
import { POST as requestOtpPost } from "@/pages/api/auth/request-otp";
import { POST as verifyOtpPost } from "@/pages/api/auth/verify-otp";
import {
  GET as listInvitationsGet,
  POST as createInvitationPost,
} from "@/pages/api/dashboard/invitations/index";
import {
  DELETE as deleteInvitationDelete,
  GET as getInvitationGet,
  PATCH as patchInvitationPatch,
} from "@/pages/api/dashboard/invitations/[id]";
import {
  GET as listGuestsGet,
  POST as createGuestsPost,
} from "@/pages/api/dashboard/invitations/[id]/guests/index";
import {
  DELETE as deleteGuestDelete,
  PATCH as patchGuestPatch,
} from "@/pages/api/dashboard/invitations/[id]/guests/[guestId]";
import {
  GET as listMediaGet,
  POST as uploadMediaPost,
} from "@/pages/api/dashboard/invitations/[id]/media/index";
import { DELETE as deleteMediaDelete } from "@/pages/api/dashboard/invitations/[id]/media/[assetId]";
import { GET as listRsvpsGet } from "@/pages/api/dashboard/invitations/[id]/rsvps/index";
import { PATCH as moderateRsvpPatch } from "@/pages/api/dashboard/invitations/[id]/rsvps/[rsvpId]";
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

async function loginTestUser(email: string, name: string): Promise<string> {
  await requestOtpPost(
    createTestContext(
      new Request("https://test.example.com/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          turnstileToken: "valid-mock-token",
        }),
      }),
    ),
  );

  const emailRecord = getLatestMockEmailFor(email.toLowerCase());
  const match = emailRecord?.text?.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error(`OTP not found for ${email}`);
  }

  const verifyRes = await verifyOtpPost(
    createTestContext(
      new Request("https://test.example.com/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          code: match[1],
          name,
        }),
      }),
    ),
  );

  const setCookie = verifyRes.headers.get("Set-Cookie") ?? "";
  const cookiePair = setCookie.split(";")[0]?.trim() ?? "";
  if (!cookiePair.startsWith(`${SESSION_COOKIE_NAME}=`)) {
    throw new Error(`Missing session cookie for ${email}`);
  }
  return cookiePair;
}

function createValidWebpFile(name = "photo.webp"): File {
  // Minimal valid RIFF + WEBP header bytes
  const bytes = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20, 0x0e, 0x00, 0x00, 0x00, 0x30, 0x01, 0x00, 0x9d,
    0x01, 0x2a, 0x01, 0x00, 0x01, 0x00,
  ]);
  return new File([bytes], name, { type: "image/webp" });
}

describe("Authorization & Anti-IDOR Integration", () => {
  beforeEach(async () => {
    clearMockEmailOutbox();
    const db = createDb(env.DB);
    await db.delete(rsvps);
    await db.delete(guests);
    await db.delete(mediaAssets);
    await db.delete(invitations);
    await db.delete(sessions);
    await db.delete(authOtps);
    await db.delete(users);
  });

  it("blocks unauthenticated access to dashboard invitation CRUD endpoints", async () => {
    const listRes = await listInvitationsGet(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations"),
      ),
    );
    expect(listRes.status).toBe(401);

    const createRes = await createInvitationPost(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            templateId: "the-wedding-times",
            slug: "unauth-test-slug",
          }),
        }),
      ),
    );
    expect(createRes.status).toBe(401);
  });

  it("enforces strict user_id ownership across GET, PATCH, DELETE and media endpoints (anti-IDOR)", async () => {
    const cookieA = await loginTestUser("usera@example.com", "User A");
    const cookieB = await loginTestUser("userb@example.com", "User B");

    // 1. User A creates invitation invA
    const createRes = await createInvitationPost(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookieA,
          },
          body: JSON.stringify({
            templateId: "the-wedding-times",
            slug: "andi-siti-2027",
          }),
        }),
      ),
    );
    expect(createRes.status).toBe(201);
    const createBody = (await createRes.json()) as {
      ok: boolean;
      data: { invitation: { id: string; slug: string; status: string } };
    };
    const invAId = createBody.data.invitation.id;
    expect(createBody.data.invitation.status).toBe("draft");

    // User A uploads a media asset to invA
    const formA = new FormData();
    formA.append("file", createValidWebpFile());
    const uploadARes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/media`,
          {
            method: "POST",
            headers: { Cookie: cookieA },
            body: formA,
          },
        ),
        { id: invAId },
      ),
    );
    expect(uploadARes.status).toBe(201);
    const uploadABody = (await uploadARes.json()) as {
      data: { asset: { id: string; r2Key: string } };
    };
    const assetAId = uploadABody.data.asset.id;
    const assetR2Key = uploadABody.data.asset.r2Key;

    // 2. User B listing only sees User B's invitations (empty)
    const listBRes = await listInvitationsGet(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations", {
          headers: { Cookie: cookieB },
        }),
      ),
    );
    expect(listBRes.status).toBe(200);
    const listBBody = (await listBRes.json()) as {
      data: { invitations: Array<{ id: string }> };
    };
    expect(listBBody.data.invitations).toHaveLength(0);

    // 3. User B attempts GET / PATCH / DELETE on invA -> must be 403 or 404
    const getBRes = await getInvitationGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}`,
          { headers: { Cookie: cookieB } },
        ),
        { id: invAId },
      ),
    );
    expect([403, 404]).toContain(getBRes.status);

    const patchBRes = await patchInvitationPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Cookie: cookieB,
            },
            body: JSON.stringify({ slug: "hijacked-slug" }),
          },
        ),
        { id: invAId },
      ),
    );
    expect([403, 404]).toContain(patchBRes.status);

    const deleteBRes = await deleteInvitationDelete(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}`,
          {
            method: "DELETE",
            headers: { Cookie: cookieB },
          },
        ),
        { id: invAId },
      ),
    );
    expect([403, 404]).toContain(deleteBRes.status);

    // 4. User B attempts media list, upload, and delete on invA -> must be rejected
    const listMediaB = await listMediaGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/media`,
          { headers: { Cookie: cookieB } },
        ),
        { id: invAId },
      ),
    );
    expect([403, 404]).toContain(listMediaB.status);

    const formB = new FormData();
    formB.append("file", createValidWebpFile("hijack.webp"));
    const uploadMediaB = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/media`,
          {
            method: "POST",
            headers: { Cookie: cookieB },
            body: formB,
          },
        ),
        { id: invAId },
      ),
    );
    expect([403, 404]).toContain(uploadMediaB.status);

    const deleteMediaB = await deleteMediaDelete(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/media/${assetAId}`,
          {
            method: "DELETE",
            headers: { Cookie: cookieB },
          },
        ),
        { id: invAId, assetId: assetAId },
      ),
    );
    expect([403, 404]).toContain(deleteMediaB.status);

    // Verify invA and its R2 asset are still intact
    const db = createDb(env.DB);
    const [invRow] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, invAId))
      .limit(1);
    expect(invRow?.slug).toBe("andi-siti-2027");
    expect(await env.MEDIA_BUCKET.get(assetR2Key)).not.toBeNull();

    // 5. User B attempts to manage guests or moderate RSVPs of invA -> must be rejected
    const createGuestARes = await createGuestsPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/guests`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: cookieA },
            body: JSON.stringify({ name: "Tamu A", phone: "081234567890" }),
          },
        ),
        { id: invAId },
      ),
    );
    expect(createGuestARes.status).toBe(201);
    const guestAId = (
      (await createGuestARes.json()) as {
        data: { guests: Array<{ id: string }> };
      }
    ).data.guests[0]!.id;

    const rsvpId = crypto.randomUUID();
    await db.insert(rsvps).values({
      id: rsvpId,
      invitationId: invAId,
      guestName: "Tamu RSVP",
      attendance: "hadir",
      guestCount: 2,
      message: "Selamat menempuh hidup baru",
      isHidden: 0,
      createdAt: new Date().toISOString(),
    });

    const listGuestsB = await listGuestsGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/guests`,
          { headers: { Cookie: cookieB } },
        ),
        { id: invAId },
      ),
    );
    expect([403, 404]).toContain(listGuestsB.status);

    const addGuestB = await createGuestsPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/guests`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: cookieB },
            body: JSON.stringify({ name: "Penyusup" }),
          },
        ),
        { id: invAId },
      ),
    );
    expect([403, 404]).toContain(addGuestB.status);

    const patchGuestB = await patchGuestPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/guests/${guestAId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Cookie: cookieB },
            body: JSON.stringify({ isSent: true }),
          },
        ),
        { id: invAId, guestId: guestAId },
      ),
    );
    expect([403, 404]).toContain(patchGuestB.status);

    const deleteGuestB = await deleteGuestDelete(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/guests/${guestAId}`,
          { method: "DELETE", headers: { Cookie: cookieB } },
        ),
        { id: invAId, guestId: guestAId },
      ),
    );
    expect([403, 404]).toContain(deleteGuestB.status);

    const listRsvpsB = await listRsvpsGet(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/rsvps`,
          { headers: { Cookie: cookieB } },
        ),
        { id: invAId },
      ),
    );
    expect([403, 404]).toContain(listRsvpsB.status);

    const moderateRsvpB = await moderateRsvpPatch(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invAId}/rsvps/${rsvpId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Cookie: cookieB },
            body: JSON.stringify({ isHidden: true }),
          },
        ),
        { id: invAId, rsvpId },
      ),
    );
    expect([403, 404]).toContain(moderateRsvpB.status);
  });

  it("validates slug rules, prevents duplicate slugs, and cleans R2 objects when deleting a draft", async () => {
    const cookieA = await loginTestUser("owner@example.com", "Owner");

    // Reserved slug rejected
    const reservedRes = await createInvitationPost(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookieA },
          body: JSON.stringify({
            templateId: "the-wedding-times",
            slug: "dashboard",
          }),
        }),
      ),
    );
    expect(reservedRes.status).toBe(400);

    // Valid draft created
    const createRes = await createInvitationPost(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookieA },
          body: JSON.stringify({
            templateId: "boarding-pass",
            slug: "budi-ani-2027",
          }),
        }),
      ),
    );
    expect(createRes.status).toBe(201);
    const {
      data: { invitation },
    } = (await createRes.json()) as {
      data: { invitation: { id: string } };
    };

    // Duplicate slug rejected with 409
    const dupRes = await createInvitationPost(
      createTestContext(
        new Request("https://test.example.com/api/dashboard/invitations", {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: cookieA },
          body: JSON.stringify({
            templateId: "full-foto",
            slug: "budi-ani-2027",
          }),
        }),
      ),
    );
    expect(dupRes.status).toBe(409);

    // Upload media then delete draft -> R2 object must be removed
    const form = new FormData();
    form.append("file", createValidWebpFile());
    const uploadRes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitation.id}/media`,
          {
            method: "POST",
            headers: { Cookie: cookieA },
            body: form,
          },
        ),
        { id: invitation.id },
      ),
    );
    expect(uploadRes.status).toBe(201);
    const {
      data: { asset },
    } = (await uploadRes.json()) as { data: { asset: { r2Key: string } } };

    const delRes = await deleteInvitationDelete(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitation.id}`,
          { method: "DELETE", headers: { Cookie: cookieA } },
        ),
        { id: invitation.id },
      ),
    );
    expect(delRes.status).toBe(200);
    expect(await env.MEDIA_BUCKET.get(asset.r2Key)).toBeNull();
  });
});

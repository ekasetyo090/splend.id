import type { APIContext } from "astro";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  authOtps,
  createDb,
  invitations,
  mediaAssets,
  plans,
  sessions,
  users,
} from "@/db/client";
import { POST as requestOtpPost } from "@/pages/api/auth/request-otp";
import { POST as verifyOtpPost } from "@/pages/api/auth/verify-otp";
import { POST as createInvitationPost } from "@/pages/api/dashboard/invitations/index";
import { POST as uploadMediaPost } from "@/pages/api/dashboard/invitations/[id]/media/index";
import { DELETE as deleteMediaDelete } from "@/pages/api/dashboard/invitations/[id]/media/[assetId]";
import { GET as serveMediaGet } from "@/pages/api/media/[...key]";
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

async function loginOwner(email = "media-owner@example.com"): Promise<string> {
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
        body: JSON.stringify({ email, code, name: "Media Owner" }),
      }),
    ),
  );
  const cookiePair = (res.headers.get("Set-Cookie") ?? "").split(";")[0]?.trim() ?? "";
  if (!cookiePair.startsWith(`${SESSION_COOKIE_NAME}=`)) {
    throw new Error("Missing session cookie");
  }
  return cookiePair;
}

function makeValidWebpBytes(): ArrayBuffer {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20, 0x0e, 0x00, 0x00, 0x00, 0x30, 0x01, 0x00, 0x9d,
    0x01, 0x2a, 0x01, 0x00, 0x01, 0x00,
  ]).buffer;
}

function makeValidJpegBytes(extraLength = 0): ArrayBuffer {
  const bytes = new Uint8Array(16 + extraLength);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe0;
  bytes[bytes.length - 2] = 0xff;
  bytes[bytes.length - 1] = 0xd9;
  return bytes.buffer;
}

function makeValidMp3Bytes(): ArrayBuffer {
  return new Uint8Array([
    0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0a,
  ]).buffer;
}

describe("R2 Media Upload & Validation Integration", () => {
  let cookie = "";
  let invitationId = "";

  beforeEach(async () => {
    clearMockEmailOutbox();
    const db = createDb(env.DB);
    await db.delete(mediaAssets);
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
            slug: "media-test-2027",
          }),
        }),
      ),
    );
    const body = (await res.json()) as {
      data: { invitation: { id: string } };
    };
    invitationId = body.data.invitation.id;
  });

  it("uploads valid WebP and JPEG, records in D1/R2, serves via /api/media, and deletes cleanly", async () => {
    const formWebp = new FormData();
    formWebp.append(
      "file",
      new File([makeValidWebpBytes()], "../../evil-original-name.webp", {
        type: "image/webp",
      }),
    );

    const uploadRes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/media`,
          { method: "POST", headers: { Cookie: cookie }, body: formWebp },
        ),
        { id: invitationId },
      ),
    );
    expect(uploadRes.status).toBe(201);
    const uploadBody = (await uploadRes.json()) as {
      ok: boolean;
      data: {
        asset: {
          id: string;
          r2Key: string;
          url: string;
          mimeType: string;
          assetType: string;
        };
      };
    };
    expect(uploadBody.ok).toBe(true);
    const { asset } = uploadBody.data;
    expect(asset.mimeType).toBe("image/webp");
    expect(asset.assetType).toBe("image");
    expect(asset.url.startsWith("https://")).toBe(true);
    expect(asset.r2Key).toMatch(
      new RegExp(`^invitations/${invitationId}/[0-9a-f-]+\\.webp$`),
    );
    expect(asset.r2Key).not.toContain("evil-original-name");

    // Exists in R2
    const r2Object = await env.MEDIA_BUCKET.get(asset.r2Key);
    expect(r2Object).not.toBeNull();

    // Served via /api/media/[...key]
    const serveRes = await serveMediaGet(
      createTestContext(
        new Request(`https://test.example.com/api/media/${asset.r2Key}`),
        { key: asset.r2Key },
      ),
    );
    expect(serveRes.status).toBe(200);
    expect(serveRes.headers.get("Content-Type")).toBe("image/webp");
    expect(serveRes.headers.get("X-Content-Type-Options")).toBe("nosniff");

    // Upload valid JPEG
    const formJpeg = new FormData();
    formJpeg.append(
      "file",
      new File([makeValidJpegBytes()], "portrait.jpg", { type: "image/jpeg" }),
    );
    const jpegRes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/media`,
          { method: "POST", headers: { Cookie: cookie }, body: formJpeg },
        ),
        { id: invitationId },
      ),
    );
    expect(jpegRes.status).toBe(201);

    // Delete first asset -> removed from R2 and D1
    const delRes = await deleteMediaDelete(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/media/${asset.id}`,
          { method: "DELETE", headers: { Cookie: cookie } },
        ),
        { id: invitationId, assetId: asset.id },
      ),
    );
    expect(delRes.status).toBe(200);
    expect(await env.MEDIA_BUCKET.get(asset.r2Key)).toBeNull();

    const db = createDb(env.DB);
    const remaining = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, asset.id));
    expect(remaining).toHaveLength(0);
  });

  it("rejects .exe and .html disguised as image/png via magic bytes validation", async () => {
    // Disguised PE executable ("MZ...") claiming image/png
    const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const formExe = new FormData();
    formExe.append(
      "file",
      new File([exeBytes], "payload.png", { type: "image/png" }),
    );
    const exeRes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/media`,
          { method: "POST", headers: { Cookie: cookie }, body: formExe },
        ),
        { id: invitationId },
      ),
    );
    expect(exeRes.status).toBe(400);
    const exeBody = (await exeRes.json()) as { error: { code: string } };
    expect(exeBody.error.code).toBe("INVALID_FILE_TYPE");

    // Disguised HTML/XSS file claiming image/png
    const htmlBytes = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    const formHtml = new FormData();
    formHtml.append(
      "file",
      new File([htmlBytes], "xss.png", { type: "image/png" }),
    );
    const htmlRes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/media`,
          { method: "POST", headers: { Cookie: cookie }, body: formHtml },
        ),
        { id: invitationId },
      ),
    );
    expect(htmlRes.status).toBe(400);

    // Ensure nothing saved to media_assets
    const db = createDb(env.DB);
    const rows = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.invitationId, invitationId));
    expect(rows).toHaveLength(0);
  });

  it("rejects files exceeding size limit (413) and enforces plans.max_photos quota", async () => {
    // 1. Oversized image (> 2 MB) -> 413
    const oversizedBytes = makeValidJpegBytes(2 * 1024 * 1024 + 100);
    const formBig = new FormData();
    formBig.append(
      "file",
      new File([oversizedBytes], "huge.jpg", { type: "image/jpeg" }),
    );
    const bigRes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/media`,
          { method: "POST", headers: { Cookie: cookie }, body: formBig },
        ),
        { id: invitationId },
      ),
    );
    expect(bigRes.status).toBe(413);

    // 2. Enforce plans.max_photos (test with custom 2-photo plan)
    const db = createDb(env.DB);
    await db
      .insert(plans)
      .values({
        id: "plan-test-2",
        name: "Test 2 Photos",
        priceIdr: 50000,
        durationMonths: 6,
        maxPhotos: 2,
        allowCustomMusic: 0,
        isActive: 1,
      })
      .onConflictDoNothing();

    await db
      .update(invitations)
      .set({ planId: "plan-test-2" })
      .where(eq(invitations.id, invitationId));

    // Upload 2 allowed photos
    for (let i = 0; i < 2; i++) {
      const f = new FormData();
      f.append(
        "file",
        new File([makeValidWebpBytes()], `ok-${i}.webp`, { type: "image/webp" }),
      );
      const okRes = await uploadMediaPost(
        createTestContext(
          new Request(
            `https://test.example.com/api/dashboard/invitations/${invitationId}/media`,
            { method: "POST", headers: { Cookie: cookie }, body: f },
          ),
          { id: invitationId },
        ),
      );
      expect(okRes.status).toBe(201);
    }

    // 3rd photo must be rejected by quota
    const f3 = new FormData();
    f3.append(
      "file",
      new File([makeValidWebpBytes()], "over-quota.webp", {
        type: "image/webp",
      }),
    );
    const overRes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/media`,
          { method: "POST", headers: { Cookie: cookie }, body: f3 },
        ),
        { id: invitationId },
      ),
    );
    expect(overRes.status).toBe(400);
    const overBody = (await overRes.json()) as { error: { code: string } };
    expect(overBody.error.code).toBe("PHOTO_QUOTA_EXCEEDED");

    // Audio upload on plan with allowCustomMusic=0 must be rejected (403)
    const fAudio = new FormData();
    fAudio.append(
      "file",
      new File([makeValidMp3Bytes()], "song.mp3", { type: "audio/mpeg" }),
    );
    const audioRes = await uploadMediaPost(
      createTestContext(
        new Request(
          `https://test.example.com/api/dashboard/invitations/${invitationId}/media`,
          { method: "POST", headers: { Cookie: cookie }, body: fAudio },
        ),
        { id: invitationId },
      ),
    );
    expect(audioRes.status).toBe(403);
  });
});

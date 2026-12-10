import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  handleScheduled,
  runDailyMaintenance,
} from "@/cron/daily-maintenance";
import {
  createDb,
  guests,
  invitations,
  mediaAssets,
  orders,
  passwordResetTokens,
  pendingRegistrations,
  rsvps,
  sessions,
  users,
} from "@/db/client";
import { getTemplateDefinition } from "@/templates/registry";

const FIXED_NOW = new Date("2026-12-09T02:00:00.000Z");
const USER_ID = "cron-test-user-1";
const DUMMY_DATA_JSON = JSON.stringify(
  getTemplateDefinition("the-wedding-times")!.dummyData,
);

function daysAgoIso(days: number, base: Date = FIXED_NOW): string {
  return new Date(base.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

function daysFromNowIso(days: number, base: Date = FIXED_NOW): string {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

async function seedTestAsset(params: {
  invitationId: string;
  r2Key: string;
  assetType?: "image" | "audio";
  createdAt?: string;
}) {
  const db = createDb(env.DB);
  const assetType = params.assetType ?? "image";
  await env.MEDIA_BUCKET.put(params.r2Key, new Uint8Array([1, 2, 3, 4]), {
    httpMetadata: {
      contentType: assetType === "image" ? "image/webp" : "audio/mpeg",
    },
  });

  await db.insert(mediaAssets).values({
    id: crypto.randomUUID(),
    invitationId: params.invitationId,
    userId: USER_ID,
    r2Key: params.r2Key,
    assetType,
    mimeType: assetType === "image" ? "image/webp" : "audio/mpeg",
    sizeBytes: 4,
    createdAt: params.createdAt ?? FIXED_NOW.toISOString(),
  });
}

describe("Cron Daily Maintenance Integration (D1 + R2)", () => {
  beforeEach(async () => {
    const db = createDb(env.DB);
    const existingAssets = await db
      .select({ r2Key: mediaAssets.r2Key })
      .from(mediaAssets);
    if (existingAssets.length > 0) {
      await env.MEDIA_BUCKET.delete(existingAssets.map((a) => a.r2Key));
    }

    await db.delete(rsvps);
    await db.delete(guests);
    await db.delete(mediaAssets);
    await db.delete(orders);
    await db.delete(invitations);
    await db.delete(sessions);
    await db.delete(passwordResetTokens);
    await db.delete(pendingRegistrations);
    await db.delete(users);

    await db.insert(users).values({
      id: USER_ID,
      email: "cron-owner@example.com",
      name: "Cron Owner",
      role: "client",
      authProvider: "email_password",
      createdAt: daysAgoIso(60),
      updatedAt: daysAgoIso(60),
    });
  });

  it("expires published invitations past expires_at while preserving active ones and R2 assets within grace period", async () => {
    const db = createDb(env.DB);

    const invPastId = "inv-pub-past";
    const invFutureId = "inv-pub-future";

    await db.insert(invitations).values([
      {
        id: invPastId,
        userId: USER_ID,
        templateId: "the-wedding-times",
        planId: "plan-6m",
        slug: "cron-pub-past",
        status: "published",
        dataJson: DUMMY_DATA_JSON,
        publishedAt: daysAgoIso(190),
        expiresAt: daysAgoIso(5), // Past expires_at, within 30-day grace period
        createdAt: daysAgoIso(190),
        updatedAt: daysAgoIso(190),
      },
      {
        id: invFutureId,
        userId: USER_ID,
        templateId: "the-wedding-times",
        planId: "plan-12m",
        slug: "cron-pub-future",
        status: "published",
        dataJson: DUMMY_DATA_JSON,
        publishedAt: daysAgoIso(30),
        expiresAt: daysFromNowIso(300),
        createdAt: daysAgoIso(30),
        updatedAt: daysAgoIso(30),
      },
    ]);

    const pastKey = `invitations/${invPastId}/photo-1.webp`;
    const futureKey = `invitations/${invFutureId}/photo-1.webp`;
    await seedTestAsset({ invitationId: invPastId, r2Key: pastKey });
    await seedTestAsset({ invitationId: invFutureId, r2Key: futureKey });

    const report = await runDailyMaintenance({
      db,
      bucket: env.MEDIA_BUCKET,
      now: FIXED_NOW,
    });

    expect(report.expiredCount).toBe(1);
    expect(report.archivedExpiredCount).toBe(0);
    expect(report.deletedR2ObjectsCount).toBe(0);

    const [pastRow] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, invPastId));
    const [futureRow] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, invFutureId));

    expect(pastRow?.status).toBe("expired");
    expect(futureRow?.status).toBe("published");

    // R2 objects must still exist during the 30-day grace period
    expect(await env.MEDIA_BUCKET.get(pastKey)).not.toBeNull();
    expect(await env.MEDIA_BUCKET.get(futureKey)).not.toBeNull();
  });

  it("archives expired invitations past the 30-day grace period and deletes their R2 assets", async () => {
    const db = createDb(env.DB);

    const invPastGraceId = "inv-exp-past-grace";
    const invInGraceId = "inv-exp-in-grace";

    await db.insert(invitations).values([
      {
        id: invPastGraceId,
        userId: USER_ID,
        templateId: "the-wedding-times",
        planId: "plan-6m",
        slug: "cron-exp-past-grace",
        status: "expired",
        dataJson: DUMMY_DATA_JSON,
        publishedAt: daysAgoIso(220),
        expiresAt: daysAgoIso(35), // > 30 days past expiry
        createdAt: daysAgoIso(220),
        updatedAt: daysAgoIso(35),
      },
      {
        id: invInGraceId,
        userId: USER_ID,
        templateId: "the-wedding-times",
        planId: "plan-6m",
        slug: "cron-exp-in-grace",
        status: "expired",
        dataJson: DUMMY_DATA_JSON,
        publishedAt: daysAgoIso(200),
        expiresAt: daysAgoIso(20), // Within 30-day grace period
        createdAt: daysAgoIso(200),
        updatedAt: daysAgoIso(20),
      },
    ]);

    const oldImgKey = `invitations/${invPastGraceId}/cover.webp`;
    const oldAudioKey = `invitations/${invPastGraceId}/bgm.mp3`;
    const graceImgKey = `invitations/${invInGraceId}/cover.webp`;

    await seedTestAsset({
      invitationId: invPastGraceId,
      r2Key: oldImgKey,
      assetType: "image",
    });
    await seedTestAsset({
      invitationId: invPastGraceId,
      r2Key: oldAudioKey,
      assetType: "audio",
    });
    await seedTestAsset({
      invitationId: invInGraceId,
      r2Key: graceImgKey,
      assetType: "image",
    });

    const report = await runDailyMaintenance({
      db,
      bucket: env.MEDIA_BUCKET,
      now: FIXED_NOW,
    });

    expect(report.archivedExpiredCount).toBe(1);
    expect(report.deletedR2ObjectsCount).toBe(2);

    const [archivedRow] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, invPastGraceId));
    const [graceRow] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, invInGraceId));

    expect(archivedRow?.status).toBe("archived");
    expect(graceRow?.status).toBe("expired");

    // R2 & media_assets deleted for archived invitation
    expect(await env.MEDIA_BUCKET.get(oldImgKey)).toBeNull();
    expect(await env.MEDIA_BUCKET.get(oldAudioKey)).toBeNull();
    const remainingArchivedAssets = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.invitationId, invPastGraceId));
    expect(remainingArchivedAssets).toHaveLength(0);

    // Grace-period invitation keeps its R2 assets
    expect(await env.MEDIA_BUCKET.get(graceImgKey)).not.toBeNull();
  });

  it("cleans R2 assets of drafts > 30 days without active orders, preserves drafts with pending orders or <= 30 days, and runs via scheduled handler", async () => {
    const db = createDb(env.DB);

    const oldDraftNoOrderId = "draft-old-no-order";
    const oldDraftExpiredOrderId = "draft-old-expired-order";
    const oldDraftPendingOrderId = "draft-old-pending-order";
    const recentDraftId = "draft-recent";

    await db.insert(invitations).values([
      {
        id: oldDraftNoOrderId,
        userId: USER_ID,
        templateId: "the-wedding-times",
        planId: null,
        slug: "cron-draft-old-none",
        status: "draft",
        dataJson: DUMMY_DATA_JSON,
        publishedAt: null,
        expiresAt: null,
        createdAt: daysAgoIso(45),
        updatedAt: daysAgoIso(45),
      },
      {
        id: oldDraftExpiredOrderId,
        userId: USER_ID,
        templateId: "the-wedding-times",
        planId: null,
        slug: "cron-draft-old-expired-ord",
        status: "draft",
        dataJson: DUMMY_DATA_JSON,
        publishedAt: null,
        expiresAt: null,
        createdAt: daysAgoIso(40),
        updatedAt: daysAgoIso(40),
      },
      {
        id: oldDraftPendingOrderId,
        userId: USER_ID,
        templateId: "the-wedding-times",
        planId: null,
        slug: "cron-draft-old-pending-ord",
        status: "draft",
        dataJson: DUMMY_DATA_JSON,
        publishedAt: null,
        expiresAt: null,
        createdAt: daysAgoIso(35),
        updatedAt: daysAgoIso(35),
      },
      {
        id: recentDraftId,
        userId: USER_ID,
        templateId: "the-wedding-times",
        planId: null,
        slug: "cron-draft-recent",
        status: "draft",
        dataJson: DUMMY_DATA_JSON,
        publishedAt: null,
        expiresAt: null,
        createdAt: daysAgoIso(10),
        updatedAt: daysAgoIso(10),
      },
    ]);

    await db.insert(orders).values([
      {
        id: "ord-expired-1",
        orderCode: "INV-20261101-EXP1",
        userId: USER_ID,
        invitationId: oldDraftExpiredOrderId,
        planId: "plan-6m",
        orderType: "activation",
        amountIdr: 99000,
        paymentGateway: "mock",
        paymentMethod: "QRIS",
        status: "expired",
        createdAt: daysAgoIso(39),
        updatedAt: daysAgoIso(38),
      },
      {
        id: "ord-pending-1",
        orderCode: "INV-20261208-PEND",
        userId: USER_ID,
        invitationId: oldDraftPendingOrderId,
        planId: "plan-6m",
        orderType: "activation",
        amountIdr: 99000,
        paymentGateway: "mock",
        paymentMethod: "QRIS",
        status: "pending",
        createdAt: daysAgoIso(1),
        updatedAt: daysAgoIso(1),
      },
    ]);

    const keyNoOrder = `invitations/${oldDraftNoOrderId}/img1.webp`;
    const keyExpOrder = `invitations/${oldDraftExpiredOrderId}/img2.webp`;
    const keyPendOrder = `invitations/${oldDraftPendingOrderId}/img3.webp`;
    const keyRecent = `invitations/${recentDraftId}/img4.webp`;

    await seedTestAsset({ invitationId: oldDraftNoOrderId, r2Key: keyNoOrder });
    await seedTestAsset({
      invitationId: oldDraftExpiredOrderId,
      r2Key: keyExpOrder,
    });
    await seedTestAsset({
      invitationId: oldDraftPendingOrderId,
      r2Key: keyPendOrder,
    });
    await seedTestAsset({ invitationId: recentDraftId, r2Key: keyRecent });

    // Invoke via Cloudflare Workers `scheduled` handler entry point
    const waitUntilPromises: Array<Promise<unknown>> = [];
    const mockCtx = {
      waitUntil: vi.fn((p: Promise<unknown>) => {
        waitUntilPromises.push(p);
      }),
      passThroughOnException: vi.fn(),
    } as unknown as ExecutionContext;

    const mockController = {
      scheduledTime: FIXED_NOW.getTime(),
      cron: "0 2 * * *",
      noRetry: vi.fn(),
    } as unknown as ScheduledController;

    await handleScheduled(mockController, env, mockCtx);
    await Promise.all(waitUntilPromises);

    expect(mockCtx.waitUntil).toHaveBeenCalledTimes(1);

    // Abandoned drafts without active orders are cleaned up & archived
    expect(await env.MEDIA_BUCKET.get(keyNoOrder)).toBeNull();
    expect(await env.MEDIA_BUCKET.get(keyExpOrder)).toBeNull();
    expect(
      await db
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.invitationId, oldDraftNoOrderId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.invitationId, oldDraftExpiredOrderId)),
    ).toHaveLength(0);

    const [rowNoOrder] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, oldDraftNoOrderId));
    const [rowExpOrder] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, oldDraftExpiredOrderId));
    expect(rowNoOrder?.status).toBe("archived");
    expect(rowExpOrder?.status).toBe("archived");

    // Draft with active pending order & recent draft are untouched
    expect(await env.MEDIA_BUCKET.get(keyPendOrder)).not.toBeNull();
    expect(await env.MEDIA_BUCKET.get(keyRecent)).not.toBeNull();

    const [rowPendOrder] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, oldDraftPendingOrderId));
    const [rowRecent] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, recentDraftId));
    expect(rowPendOrder?.status).toBe("draft");
    expect(rowRecent?.status).toBe("draft");
  });

  it("cleans up expired pending_registrations and expired password_reset_tokens while keeping active rows", async () => {
    const db = createDb(env.DB);

    await db.insert(pendingRegistrations).values([
      {
        id: "pending-expired-1",
        email: "expired-pending@example.com",
        name: "Expired Pending",
        passwordHash: "pbkdf2_sha256$100000$00$00",
        otpCodeHash: "hash-exp",
        attempts: 0,
        expiresAt: new Date(FIXED_NOW.getTime() - 60_000).toISOString(),
        createdAt: daysAgoIso(1),
        updatedAt: daysAgoIso(1),
      },
      {
        id: "pending-active-1",
        email: "active-pending@example.com",
        name: "Active Pending",
        passwordHash: "pbkdf2_sha256$100000$00$00",
        otpCodeHash: "hash-act",
        attempts: 0,
        expiresAt: new Date(FIXED_NOW.getTime() + 5 * 60_000).toISOString(),
        createdAt: FIXED_NOW.toISOString(),
        updatedAt: FIXED_NOW.toISOString(),
      },
    ]);

    await db.insert(passwordResetTokens).values([
      {
        id: "reset-expired-1",
        userId: USER_ID,
        tokenHash: "reset-hash-exp",
        expiresAt: new Date(FIXED_NOW.getTime() - 60_000).toISOString(),
        consumedAt: null,
        createdAt: daysAgoIso(1),
      },
      {
        id: "reset-active-1",
        userId: USER_ID,
        tokenHash: "reset-hash-act",
        expiresAt: new Date(FIXED_NOW.getTime() + 10 * 60_000).toISOString(),
        consumedAt: null,
        createdAt: FIXED_NOW.toISOString(),
      },
    ]);

    const report = await runDailyMaintenance({
      db,
      bucket: env.MEDIA_BUCKET,
      now: FIXED_NOW,
    });

    expect(report.cleanedPendingRegistrationsCount).toBe(1);
    expect(report.cleanedPasswordResetTokensCount).toBe(1);

    const remainingPending = await db.select().from(pendingRegistrations);
    expect(remainingPending.map((r) => r.id)).toEqual(["pending-active-1"]);

    const remainingResetTokens = await db.select().from(passwordResetTokens);
    expect(remainingResetTokens.map((r) => r.id)).toEqual(["reset-active-1"]);
  });
});

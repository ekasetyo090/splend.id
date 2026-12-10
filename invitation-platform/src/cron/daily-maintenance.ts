import { and, eq, inArray, isNotNull, lt, notExists } from "drizzle-orm";
import {
  GRACE_PERIOD_DAYS,
  isPastGracePeriod,
} from "@/core/pricing/lifecycle";
import { createDb, type Database } from "@/db/client";
import {
  invitations,
  mediaAssets,
  orders,
  passwordResetTokens,
  pendingRegistrations,
} from "@/db/schema";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const R2_DELETE_BATCH_SIZE = 1000;

export interface DailyMaintenanceInput {
  db: Database;
  bucket: R2Bucket;
  now?: Date;
}

export interface DailyMaintenanceReport {
  ranAt: string;
  expiredCount: number;
  archivedExpiredCount: number;
  cleanedDraftCount: number;
  deletedR2ObjectsCount: number;
  cleanedPendingRegistrationsCount: number;
  cleanedPasswordResetTokensCount: number;
}

/**
 * Deletes all R2 objects registered in `media_assets` for an invitation
 * and removes their metadata rows from D1.
 */
async function deleteInvitationMediaAssets(
  db: Database,
  bucket: R2Bucket,
  invitationId: string,
): Promise<number> {
  const assets = await db
    .select({ id: mediaAssets.id, r2Key: mediaAssets.r2Key })
    .from(mediaAssets)
    .where(eq(mediaAssets.invitationId, invitationId));

  if (assets.length === 0) {
    return 0;
  }

  const keys = assets.map((asset) => asset.r2Key);
  for (let i = 0; i < keys.length; i += R2_DELETE_BATCH_SIZE) {
    const chunk = keys.slice(i, i + R2_DELETE_BATCH_SIZE);
    await bucket.delete(chunk);
  }

  await db
    .delete(mediaAssets)
    .where(eq(mediaAssets.invitationId, invitationId));

  return keys.length;
}

/**
 * Daily Cloudflare Cron maintenance task (`0 2 * * *`):
 * 1. Marks `published` invitations whose `expires_at` is in the past as `expired`.
 * 2. Archives `expired` invitations past the 30-day grace period and deletes their R2 assets.
 * 3. Cleans up R2 assets (and archives) `draft` invitations older than 30 days with no active order.
 */
export async function runDailyMaintenance(
  input: DailyMaintenanceInput,
): Promise<DailyMaintenanceReport> {
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const cutoffIso = new Date(
    now.getTime() - GRACE_PERIOD_DAYS * MS_PER_DAY,
  ).toISOString();

  // 1. Transition published invitations past expires_at -> expired
  const expiredRows = await input.db
    .update(invitations)
    .set({
      status: "expired",
      updatedAt: nowIso,
    })
    .where(
      and(
        eq(invitations.status, "published"),
        isNotNull(invitations.expiresAt),
        lt(invitations.expiresAt, nowIso),
      ),
    )
    .returning({ id: invitations.id });

  // 2. Archive expired invitations past 30-day grace period & remove R2 assets
  const expiredGraceCandidates = await input.db
    .select({ id: invitations.id, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(
      and(
        eq(invitations.status, "expired"),
        isNotNull(invitations.expiresAt),
        lt(invitations.expiresAt, cutoffIso),
      ),
    );

  let archivedExpiredCount = 0;
  let deletedR2ObjectsCount = 0;

  for (const inv of expiredGraceCandidates) {
    if (!inv.expiresAt || !isPastGracePeriod(inv.expiresAt, now)) {
      continue;
    }

    deletedR2ObjectsCount += await deleteInvitationMediaAssets(
      input.db,
      input.bucket,
      inv.id,
    );

    const updated = await input.db
      .update(invitations)
      .set({
        status: "archived",
        updatedAt: nowIso,
      })
      .where(
        and(eq(invitations.id, inv.id), eq(invitations.status, "expired")),
      )
      .returning({ id: invitations.id });

    archivedExpiredCount += updated.length;
  }

  // 3. Clean up R2 assets of abandoned drafts (> 30 days without active pending/paid orders)
  const staleDraftCandidates = await input.db
    .select({ id: invitations.id })
    .from(invitations)
    .where(
      and(
        eq(invitations.status, "draft"),
        lt(invitations.updatedAt, cutoffIso),
        notExists(
          input.db
            .select({ id: orders.id })
            .from(orders)
            .where(
              and(
                eq(orders.invitationId, invitations.id),
                inArray(orders.status, ["pending", "paid"]),
              ),
            ),
        ),
      ),
    );

  let cleanedDraftCount = 0;

  for (const draft of staleDraftCandidates) {
    deletedR2ObjectsCount += await deleteInvitationMediaAssets(
      input.db,
      input.bucket,
      draft.id,
    );

    const updated = await input.db
      .update(invitations)
      .set({
        status: "archived",
        updatedAt: nowIso,
      })
      .where(
        and(eq(invitations.id, draft.id), eq(invitations.status, "draft")),
      )
      .returning({ id: invitations.id });

    cleanedDraftCount += updated.length;
  }

  // 4. Clean up expired pending registrations and expired password reset tokens
  const cleanedPendingRows = await input.db
    .delete(pendingRegistrations)
    .where(lt(pendingRegistrations.expiresAt, nowIso))
    .returning({ id: pendingRegistrations.id });

  const cleanedResetTokenRows = await input.db
    .delete(passwordResetTokens)
    .where(lt(passwordResetTokens.expiresAt, nowIso))
    .returning({ id: passwordResetTokens.id });

  const report: DailyMaintenanceReport = {
    ranAt: nowIso,
    expiredCount: expiredRows.length,
    archivedExpiredCount,
    cleanedDraftCount,
    deletedR2ObjectsCount,
    cleanedPendingRegistrationsCount: cleanedPendingRows.length,
    cleanedPasswordResetTokensCount: cleanedResetTokenRows.length,
  };

  console.info(
    JSON.stringify({
      event: "cron.daily_maintenance.completed",
      ...report,
    }),
  );

  return report;
}

/**
 * Cloudflare Workers `scheduled` handler entry point for daily maintenance cron.
 */
export async function handleScheduled(
  controller: ScheduledController,
  env: Pick<Cloudflare.Env, "DB" | "MEDIA_BUCKET">,
  ctx: ExecutionContext,
): Promise<void> {
  const scheduledNow = controller.scheduledTime
    ? new Date(controller.scheduledTime)
    : new Date();

  const maintenanceTask = runDailyMaintenance({
    db: createDb(env.DB),
    bucket: env.MEDIA_BUCKET,
    now: scheduledNow,
  }).then(() => undefined);

  ctx.waitUntil(maintenanceTask);
  await maintenanceTask;
}

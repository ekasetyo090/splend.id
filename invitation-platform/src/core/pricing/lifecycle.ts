export const GRACE_PERIOD_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type InvitationStatus = "draft" | "published" | "expired" | "archived";
export type OrderType = "activation" | "renewal";

/**
 * Adds `months` calendar months in UTC, clamping the day of month to avoid
 * month-overflow rollovers (e.g., Jan 31 + 1 month -> Feb 28/29).
 */
export function addMonthsUtc(baseDate: Date, months: number): Date {
  if (!Number.isInteger(months) || months <= 0) {
    throw new Error("durationMonths harus bilangan bulat positif.");
  }

  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth();
  const day = baseDate.getUTCDate();

  const targetMonthIndex = month + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, normalizedMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      normalizedMonth,
      clampedDay,
      baseDate.getUTCHours(),
      baseDate.getUTCMinutes(),
      baseDate.getUTCSeconds(),
      baseDate.getUTCMilliseconds(),
    ),
  );
}

export interface LifecycleCalculationInput {
  currentStatus: InvitationStatus;
  currentPublishedAt: string | null;
  currentExpiresAt: string | null;
  durationMonths: number;
  now?: Date;
}

export interface LifecycleCalculationResult {
  orderType: OrderType;
  status: "published";
  publishedAt: string;
  expiresAt: string;
}

/**
 * Calculates updated invitation lifecycle timestamps upon a confirmed payment:
 * - New activation (`draft` or never published): starts from `now`.
 * - Active renewal (`published` with future `expires_at`): extends from existing `expires_at`.
 * - Expired renewal (`expired` or past `expires_at`): restarts from `now` and returns to `published`.
 */
export function calculatePaidLifecycle(
  input: LifecycleCalculationInput,
): LifecycleCalculationResult {
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();

  if (input.currentStatus === "archived") {
    throw new Error("Undangan yang sudah diarsipkan tidak dapat diaktifkan kembali.");
  }

  const isCurrentlyPublished = input.currentStatus === "published";
  const currentExpiresDate = input.currentExpiresAt
    ? new Date(input.currentExpiresAt)
    : null;
  const hasValidFutureExpiry =
    currentExpiresDate !== null &&
    !Number.isNaN(currentExpiresDate.getTime()) &&
    currentExpiresDate.getTime() > now.getTime();

  // New activation when still draft or never published
  if (input.currentStatus === "draft" && !input.currentPublishedAt) {
    return {
      orderType: "activation",
      status: "published",
      publishedAt: nowIso,
      expiresAt: addMonthsUtc(now, input.durationMonths).toISOString(),
    };
  }

  // Renewal while still active: add duration on top of existing expires_at
  if (isCurrentlyPublished && hasValidFutureExpiry && currentExpiresDate) {
    return {
      orderType: "renewal",
      status: "published",
      publishedAt: input.currentPublishedAt ?? nowIso,
      expiresAt: addMonthsUtc(currentExpiresDate, input.durationMonths).toISOString(),
    };
  }

  // Renewal when expired (or published with past expiry): start fresh from now
  return {
    orderType: "renewal",
    status: "published",
    publishedAt: input.currentPublishedAt ?? nowIso,
    expiresAt: addMonthsUtc(now, input.durationMonths).toISOString(),
  };
}

/**
 * Returns the UTC timestamp after which an expired invitation leaves the 30-day grace period.
 */
export function getGracePeriodDeadline(expiresAtIso: string): Date {
  const expiresDate = new Date(expiresAtIso);
  if (Number.isNaN(expiresDate.getTime())) {
    throw new Error("Format expires_at tidak valid.");
  }
  return new Date(expiresDate.getTime() + GRACE_PERIOD_DAYS * MS_PER_DAY);
}

export function isWithinGracePeriod(expiresAtIso: string, now: Date = new Date()): boolean {
  const expiresDate = new Date(expiresAtIso);
  if (Number.isNaN(expiresDate.getTime())) {
    return false;
  }
  const deadline = getGracePeriodDeadline(expiresAtIso);
  return now.getTime() >= expiresDate.getTime() && now.getTime() <= deadline.getTime();
}

export function isPastGracePeriod(expiresAtIso: string, now: Date = new Date()): boolean {
  const deadline = getGracePeriodDeadline(expiresAtIso);
  return now.getTime() > deadline.getTime();
}

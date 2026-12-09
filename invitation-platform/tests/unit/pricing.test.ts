import { describe, expect, it } from "vitest";
import {
  addMonthsUtc,
  calculatePaidLifecycle,
  getGracePeriodDeadline,
  isPastGracePeriod,
  isWithinGracePeriod,
} from "@/core/pricing/lifecycle";

describe("pricing & lifecycle calculations", () => {
  it("calculates expires_at for 6-month and 12-month new activations", () => {
    const now = new Date("2026-12-09T02:30:00.000Z");

    const sixMonths = calculatePaidLifecycle({
      currentStatus: "draft",
      currentPublishedAt: null,
      currentExpiresAt: null,
      durationMonths: 6,
      now,
    });

    expect(sixMonths).toEqual({
      orderType: "activation",
      status: "published",
      publishedAt: "2026-12-09T02:30:00.000Z",
      expiresAt: "2027-06-09T02:30:00.000Z",
    });

    const twelveMonths = calculatePaidLifecycle({
      currentStatus: "draft",
      currentPublishedAt: null,
      currentExpiresAt: null,
      durationMonths: 12,
      now,
    });

    expect(twelveMonths).toEqual({
      orderType: "activation",
      status: "published",
      publishedAt: "2026-12-09T02:30:00.000Z",
      expiresAt: "2027-12-09T02:30:00.000Z",
    });
  });

  it("extends from existing expires_at when renewing an active published invitation", () => {
    const now = new Date("2026-12-09T00:00:00.000Z");
    const renewal = calculatePaidLifecycle({
      currentStatus: "published",
      currentPublishedAt: "2026-08-01T00:00:00.000Z",
      currentExpiresAt: "2027-02-01T00:00:00.000Z",
      durationMonths: 6,
      now,
    });

    expect(renewal).toEqual({
      orderType: "renewal",
      status: "published",
      publishedAt: "2026-08-01T00:00:00.000Z",
      expiresAt: "2027-08-01T00:00:00.000Z",
    });
  });

  it("restarts from now when renewing an expired invitation", () => {
    const now = new Date("2026-12-09T10:00:00.000Z");
    const renewal = calculatePaidLifecycle({
      currentStatus: "expired",
      currentPublishedAt: "2026-05-01T00:00:00.000Z",
      currentExpiresAt: "2026-11-01T00:00:00.000Z",
      durationMonths: 6,
      now,
    });

    expect(renewal).toEqual({
      orderType: "renewal",
      status: "published",
      publishedAt: "2026-05-01T00:00:00.000Z",
      expiresAt: "2027-06-09T10:00:00.000Z",
    });
  });

  it("clamps end-of-month dates cleanly without overflowing to the next month", () => {
    const aug31 = new Date("2026-08-31T00:00:00.000Z");
    expect(addMonthsUtc(aug31, 6).toISOString()).toBe("2027-02-28T00:00:00.000Z");
  });

  it("tracks the 30-day grace period accurately", () => {
    const expiresAt = "2026-11-01T00:00:00.000Z";
    expect(getGracePeriodDeadline(expiresAt).toISOString()).toBe(
      "2026-12-01T00:00:00.000Z",
    );
    expect(isWithinGracePeriod(expiresAt, new Date("2026-11-15T00:00:00.000Z"))).toBe(
      true,
    );
    expect(isPastGracePeriod(expiresAt, new Date("2026-12-02T00:00:00.000Z"))).toBe(
      true,
    );
  });
});

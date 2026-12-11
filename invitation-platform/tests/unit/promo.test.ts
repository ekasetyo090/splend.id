import { describe, expect, it } from "vitest";
import {
  evaluatePromoDiscount,
  MIN_PAYABLE_AMOUNT_IDR,
  normalizePromoCode,
  PromoCodeFormatSchema,
  type PromoDiscountRule,
} from "@/core/pricing/promo";

function makePromo(
  overrides: Partial<PromoDiscountRule> = {},
): PromoDiscountRule {
  return {
    code: "LAUNCH30",
    description: "Promo Launching 30%",
    discountType: "percent",
    discountValue: 30,
    maxDiscountIdr: null,
    minOrderIdr: 0,
    maxUses: null,
    usedCount: 0,
    startsAt: null,
    expiresAt: null,
    isActive: 1,
    ...overrides,
  };
}

describe("promo code normalization & format validation", () => {
  it("normalizes promo codes with trim and uppercase", () => {
    expect(normalizePromoCode("  launch_30-ok  ")).toBe("LAUNCH_30-OK");
  });

  it("validates promo code format ^[A-Z0-9_-]{3,32}$", () => {
    expect(PromoCodeFormatSchema.parse(" launch30 ")).toBe("LAUNCH30");
    expect(PromoCodeFormatSchema.safeParse("WO_PARTNER-2026").success).toBe(
      true,
    );
    expect(PromoCodeFormatSchema.safeParse("AB").success).toBe(false);
    expect(PromoCodeFormatSchema.safeParse("A".repeat(33)).success).toBe(false);
    expect(PromoCodeFormatSchema.safeParse("LAUNCH 30").success).toBe(false);
    expect(PromoCodeFormatSchema.safeParse("LAUNCH@30").success).toBe(false);
  });
});

describe("evaluatePromoDiscount", () => {
  const now = new Date("2026-12-11T00:00:00.000Z");

  it("calculates percentage discount accurately without maxDiscountIdr", () => {
    const res = evaluatePromoDiscount({
      planPriceIdr: 99_000,
      promo: makePromo({ discountType: "percent", discountValue: 30 }),
      now,
    });

    expect(res).toEqual({
      ok: true,
      promoCode: "LAUNCH30",
      originalAmountIdr: 99_000,
      discountIdr: 29_700,
      finalAmountIdr: 69_300,
      description: "Promo Launching 30%",
    });
  });

  it("caps percentage discount at maxDiscountIdr", () => {
    const res = evaluatePromoDiscount({
      planPriceIdr: 149_000,
      promo: makePromo({
        code: "HEMATMAX",
        discountType: "percent",
        discountValue: 50,
        maxDiscountIdr: 40_000,
      }),
      now,
    });

    expect(res).toEqual({
      ok: true,
      promoCode: "HEMATMAX",
      originalAmountIdr: 149_000,
      discountIdr: 40_000,
      finalAmountIdr: 109_000,
      description: "Promo Launching 30%",
    });
  });

  it("calculates fixed discount and enforces MIN_PAYABLE_AMOUNT_IDR floor", () => {
    const normalFixed = evaluatePromoDiscount({
      planPriceIdr: 149_000,
      promo: makePromo({
        code: "POTONG25K",
        discountType: "fixed",
        discountValue: 25_000,
      }),
      now,
    });
    expect(normalFixed).toMatchObject({
      ok: true,
      discountIdr: 25_000,
      finalAmountIdr: 124_000,
    });

    // Excess discount must still preserve MIN_PAYABLE_AMOUNT_IDR (Rp 10.000)
    const clampedFixed = evaluatePromoDiscount({
      planPriceIdr: 25_000,
      promo: makePromo({
        code: "BESAR50K",
        discountType: "fixed",
        discountValue: 50_000,
      }),
      now,
    });
    expect(clampedFixed).toEqual({
      ok: true,
      promoCode: "BESAR50K",
      originalAmountIdr: 25_000,
      discountIdr: 25_000 - MIN_PAYABLE_AMOUNT_IDR,
      finalAmountIdr: MIN_PAYABLE_AMOUNT_IDR,
      description: "Promo Launching 30%",
    });
  });

  it("rejects inactive, not-started, expired, exhausted, and below-min-order promos", () => {
    const inactive = evaluatePromoDiscount({
      planPriceIdr: 99_000,
      promo: makePromo({ isActive: 0 }),
      now,
    });
    expect(inactive.ok).toBe(false);
    if (!inactive.ok) expect(inactive.code).toBe("PROMO_INACTIVE");

    const notStarted = evaluatePromoDiscount({
      planPriceIdr: 99_000,
      promo: makePromo({ startsAt: "2026-12-12T00:00:00.000Z" }),
      now,
    });
    expect(notStarted.ok).toBe(false);
    if (!notStarted.ok) expect(notStarted.code).toBe("PROMO_NOT_STARTED");

    const expiredAtBoundary = evaluatePromoDiscount({
      planPriceIdr: 99_000,
      promo: makePromo({ expiresAt: "2026-12-11T00:00:00.000Z" }),
      now,
    });
    expect(expiredAtBoundary.ok).toBe(false);
    if (!expiredAtBoundary.ok) expect(expiredAtBoundary.code).toBe("PROMO_EXPIRED");

    const exhausted = evaluatePromoDiscount({
      planPriceIdr: 99_000,
      promo: makePromo({ maxUses: 10, usedCount: 10 }),
      now,
    });
    expect(exhausted.ok).toBe(false);
    if (!exhausted.ok) expect(exhausted.code).toBe("PROMO_QUOTA_EXHAUSTED");

    const belowMin = evaluatePromoDiscount({
      planPriceIdr: 99_000,
      promo: makePromo({ minOrderIdr: 149_000 }),
      now,
    });
    expect(belowMin.ok).toBe(false);
    if (!belowMin.ok) expect(belowMin.code).toBe("PROMO_MIN_ORDER_NOT_MET");
  });
});

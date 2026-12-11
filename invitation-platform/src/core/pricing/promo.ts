import { z } from "zod";

export const MIN_PAYABLE_AMOUNT_IDR = 10_000;

export function normalizePromoCode(code: string): string {
  return code.trim().toUpperCase();
}

export const PromoCodeFormatSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(
    z
      .string()
      .regex(
        /^[A-Z0-9_-]{3,32}$/,
        "Kode voucher wajib 3–32 karakter (huruf A-Z, angka 0-9, '-' atau '_').",
      ),
  );

export interface PromoDiscountRule {
  code: string;
  description?: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  maxDiscountIdr: number | null;
  minOrderIdr: number;
  maxUses: number | null;
  usedCount: number;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: number | boolean;
}

export type PromoEvaluationErrorCode =
  | "PROMO_NOT_FOUND"
  | "PROMO_INACTIVE"
  | "PROMO_NOT_STARTED"
  | "PROMO_EXPIRED"
  | "PROMO_QUOTA_EXHAUSTED"
  | "PROMO_MIN_ORDER_NOT_MET";

export type EvaluatePromoResult =
  | {
      ok: true;
      promoCode: string;
      originalAmountIdr: number;
      discountIdr: number;
      finalAmountIdr: number;
      description: string;
    }
  | {
      ok: false;
      code: PromoEvaluationErrorCode;
      message: string;
    };

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

/**
 * Evaluates a promo voucher strictly in-memory without I/O.
 * Enforces active flag, validity window, usage quota, minimum order,
 * max discount cap, and MIN_PAYABLE_AMOUNT_IDR floor.
 */
export function evaluatePromoDiscount(params: {
  planPriceIdr: number;
  promo: PromoDiscountRule | null | undefined;
  now?: Date;
}): EvaluatePromoResult {
  const { planPriceIdr, promo } = params;
  const nowMs = (params.now ?? new Date()).getTime();

  if (!promo) {
    return {
      ok: false,
      code: "PROMO_NOT_FOUND",
      message: "Kode voucher tidak ditemukan.",
    };
  }

  const isActive =
    typeof promo.isActive === "boolean"
      ? promo.isActive
      : promo.isActive === 1;

  if (!isActive) {
    return {
      ok: false,
      code: "PROMO_INACTIVE",
      message: "Kode voucher sedang tidak aktif.",
    };
  }

  if (promo.startsAt !== null) {
    const startsAtMs = new Date(promo.startsAt).getTime();
    if (Number.isNaN(startsAtMs) || startsAtMs > nowMs) {
      return {
        ok: false,
        code: "PROMO_NOT_STARTED",
        message: "Kode voucher belum memasuki periode berlaku.",
      };
    }
  }

  if (promo.expiresAt !== null) {
    const expiresAtMs = new Date(promo.expiresAt).getTime();
    if (Number.isNaN(expiresAtMs) || expiresAtMs <= nowMs) {
      return {
        ok: false,
        code: "PROMO_EXPIRED",
        message: "Kode voucher sudah kadaluarsa.",
      };
    }
  }

  if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
    return {
      ok: false,
      code: "PROMO_QUOTA_EXHAUSTED",
      message: "Kuota pemakaian kode voucher sudah habis.",
    };
  }

  if (planPriceIdr < promo.minOrderIdr) {
    return {
      ok: false,
      code: "PROMO_MIN_ORDER_NOT_MET",
      message: `Minimal transaksi untuk voucher ini adalah ${formatRupiah(promo.minOrderIdr)}.`,
    };
  }

  let rawDiscountIdr = 0;
  if (promo.discountType === "percent") {
    rawDiscountIdr = Math.floor((planPriceIdr * promo.discountValue) / 100);
    if (promo.maxDiscountIdr !== null && promo.maxDiscountIdr >= 0) {
      rawDiscountIdr = Math.min(rawDiscountIdr, promo.maxDiscountIdr);
    }
  } else {
    rawDiscountIdr = Math.max(0, Math.floor(promo.discountValue));
  }

  const finalAmountIdr = Math.max(
    MIN_PAYABLE_AMOUNT_IDR,
    planPriceIdr - rawDiscountIdr,
  );
  const effectiveDiscountIdr = Math.max(0, planPriceIdr - finalAmountIdr);

  return {
    ok: true,
    promoCode: normalizePromoCode(promo.code),
    originalAmountIdr: planPriceIdr,
    discountIdr: effectiveDiscountIdr,
    finalAmountIdr,
    description: promo.description ?? "",
  };
}

import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { calculatePaidLifecycle } from "@/core/pricing/lifecycle";
import type { PartnerBrandingInput } from "@/core/schemas/partner";
import type { Database } from "@/db/client";
import {
  creditBundles,
  creditOrders,
  creditTransactions,
  plans,
  users,
} from "@/db/schema";
import type { AuthUser, ServiceResult } from "@/services/auth/service";
import { findOwnedInvitation } from "@/services/dashboard/invitations.service";
import {
  generateOrderCode,
  resolvePaymentCallbackUrl,
} from "@/services/payment/payment.service";
import {
  getSupportedPaymentMethodsForProvider,
  SUPPORTED_PAYMENT_METHOD_CODES,
  type PaymentGatewayAdapter,
} from "@/services/payment/types";

export const CheckoutCreditBundleInputSchema = z.object({
  bundleId: z.string().trim().min(1, "Paket bundling kredit wajib dipilih."),
  method: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) => SUPPORTED_PAYMENT_METHOD_CODES.includes(v),
      "Metode pembayaran tidak didukung.",
    ),
});

export const RedeemCreditsInputSchema = z.object({
  invitationId: z.string().trim().min(1, "ID undangan wajib diisi."),
  planId: z.string().trim().min(1, "Paket langganan wajib dipilih."),
});

export interface CreditBundleDto {
  id: string;
  name: string;
  description: string;
  credits: number;
  priceIdr: number;
  originalPriceIdr: number | null;
  promoLabel: string | null;
}

export interface CreditOrderDto {
  id: string;
  orderCode: string;
  bundleId: string;
  bundleName: string;
  creditsAmount: number;
  amountIdr: number;
  paymentGateway: string;
  paymentMethod: string;
  status: "pending" | "paid" | "expired" | "failed";
  gatewayRef: string | null;
  checkoutUrl: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreditTransactionDto {
  id: string;
  type: "bundle_purchase" | "redemption" | "admin_adjustment";
  delta: number;
  balanceAfter: number;
  referenceId: string | null;
  note: string;
  createdAt: string;
}

export interface UserCreditsOverviewDto {
  creditBalance: number;
  canSelfCobrand: boolean;
  partnerName: string | null;
  partnerUrl: string | null;
  bundles: CreditBundleDto[];
  recentOrders: CreditOrderDto[];
  transactions: CreditTransactionDto[];
}

export interface SelfPartnerBrandingDto {
  partnerName: string | null;
  partnerUrl: string | null;
  canSelfCobrand: boolean;
}

export interface CreditCheckoutResultDto {
  orderCode: string;
  checkoutUrl: string;
  gatewayRef: string;
  amountIdr: number;
  creditsAmount: number;
  status: "pending";
  paymentGateway: string;
  paymentMethod: string;
  qrUrl?: string;
  payCode?: string;
  expiredAt: string;
}

export interface RedeemCreditsResultDto {
  orderCode: string;
  invitationStatus: "published";
  expiresAt: string;
  creditsUsed: number;
  remainingCredits: number;
}

export function generateCreditOrderCode(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `CRD-${y}${m}${d}-${suffix}`;
}

export async function getUserCreditsOverview(params: {
  db: Database;
  user: AuthUser;
}): Promise<UserCreditsOverviewDto> {
  const [[userRow], bundleRows, orderRows, txRows] = await Promise.all([
    params.db
      .select({
        creditBalance: users.creditBalance,
        canSelfCobrand: users.canSelfCobrand,
        partnerName: users.partnerName,
        partnerUrl: users.partnerUrl,
      })
      .from(users)
      .where(eq(users.id, params.user.id))
      .limit(1),
    params.db
      .select()
      .from(creditBundles)
      .where(eq(creditBundles.isActive, 1))
      .orderBy(asc(creditBundles.credits), asc(creditBundles.priceIdr)),
    params.db
      .select({
        order: creditOrders,
        bundleName: creditBundles.name,
      })
      .from(creditOrders)
      .innerJoin(creditBundles, eq(creditOrders.bundleId, creditBundles.id))
      .where(eq(creditOrders.userId, params.user.id))
      .orderBy(desc(creditOrders.createdAt))
      .limit(20),
    params.db
      .select()
      .from(creditTransactions)
      .where(eq(creditTransactions.userId, params.user.id))
      .orderBy(desc(creditTransactions.createdAt))
      .limit(30),
  ]);

  return {
    creditBalance: userRow?.creditBalance ?? 0,
    canSelfCobrand:
      userRow?.canSelfCobrand === 1 || params.user.role === "admin",
    partnerName: userRow?.partnerName ?? null,
    partnerUrl: userRow?.partnerUrl ?? null,
    bundles: bundleRows.map((b) => ({
      id: b.id,
      name: b.name,
      description: b.description,
      credits: b.credits,
      priceIdr: b.priceIdr,
      originalPriceIdr: b.originalPriceIdr ?? null,
      promoLabel: b.promoLabel ?? null,
    })),
    recentOrders: orderRows.map((r) => ({
      id: r.order.id,
      orderCode: r.order.orderCode,
      bundleId: r.order.bundleId,
      bundleName: r.bundleName,
      creditsAmount: r.order.creditsAmount,
      amountIdr: r.order.amountIdr,
      paymentGateway: r.order.paymentGateway,
      paymentMethod: r.order.paymentMethod,
      status: r.order.status,
      gatewayRef: r.order.gatewayRef,
      checkoutUrl: r.order.checkoutUrl,
      paidAt: r.order.paidAt,
      createdAt: r.order.createdAt,
      updatedAt: r.order.updatedAt,
    })),
    transactions: txRows.map((t) => ({
      id: t.id,
      type: t.type,
      delta: t.delta,
      balanceAfter: t.balanceAfter,
      referenceId: t.referenceId ?? null,
      note: t.note,
      createdAt: t.createdAt,
    })),
  };
}

export async function getOwnedCreditOrderByCode(params: {
  db: Database;
  orderCode: string;
  user: AuthUser;
}): Promise<ServiceResult<{ order: CreditOrderDto }>> {
  const cleanCode = params.orderCode.trim();
  if (!cleanCode) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_ORDER_CODE",
      message: "Kode order kredit tidak valid.",
    };
  }

  const condition =
    params.user.role === "admin"
      ? eq(creditOrders.orderCode, cleanCode)
      : and(
          eq(creditOrders.orderCode, cleanCode),
          eq(creditOrders.userId, params.user.id),
        );

  const [row] = await params.db
    .select({
      order: creditOrders,
      bundleName: creditBundles.name,
    })
    .from(creditOrders)
    .innerJoin(creditBundles, eq(creditOrders.bundleId, creditBundles.id))
    .where(condition)
    .limit(1);

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "ORDER_NOT_FOUND",
      message: "Order pembelian kredit tidak ditemukan.",
    };
  }

  return {
    ok: true,
    data: {
      order: {
        id: row.order.id,
        orderCode: row.order.orderCode,
        bundleId: row.order.bundleId,
        bundleName: row.bundleName,
        creditsAmount: row.order.creditsAmount,
        amountIdr: row.order.amountIdr,
        paymentGateway: row.order.paymentGateway,
        paymentMethod: row.order.paymentMethod,
        status: row.order.status,
        gatewayRef: row.order.gatewayRef,
        checkoutUrl: row.order.checkoutUrl,
        paidAt: row.order.paidAt,
        createdAt: row.order.createdAt,
        updatedAt: row.order.updatedAt,
      },
    },
  };
}

export async function createCreditBundleCheckout(params: {
  db: Database;
  paymentAdapter: PaymentGatewayAdapter;
  fallbackAdapter?: PaymentGatewayAdapter | null;
  user: AuthUser;
  input: z.infer<typeof CheckoutCreditBundleInputSchema>;
  baseUrl: string;
  now?: Date;
}): Promise<ServiceResult<CreditCheckoutResultDto>> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const cleanBaseUrl = params.baseUrl.replace(/\/+$/, "");

  const allowedMethods = getSupportedPaymentMethodsForProvider(
    params.paymentAdapter.providerName,
  );
  if (!allowedMethods.some((m) => m.code === params.input.method)) {
    return {
      ok: false,
      status: 400,
      code: "PAYMENT_METHOD_UNAVAILABLE",
      message:
        "Metode pembayaran yang dipilih saat ini tidak tersedia. Silakan pilih QRIS atau Virtual Account.",
    };
  }

  const [bundle] = await params.db
    .select()
    .from(creditBundles)
    .where(
      and(
        eq(creditBundles.id, params.input.bundleId),
        eq(creditBundles.isActive, 1),
      ),
    )
    .limit(1);

  if (!bundle) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_CREDIT_BUNDLE",
      message: "Paket bundling kredit tidak tersedia atau tidak aktif.",
    };
  }

  const orderCode = generateCreditOrderCode(now);
  const expiredTimeUnix = Math.floor(now.getTime() / 1000) + 24 * 60 * 60;
  const returnUrl = `${cleanBaseUrl}/dashboard`;
  const baseInvoicePayload = {
    orderCode,
    amountIdr: bundle.priceIdr,
    method: params.input.method,
    customerName: params.user.name,
    customerEmail: params.user.email,
    itemName: `${bundle.name} (${bundle.credits} Kredit)`,
    returnUrl,
    expiredTimeUnix,
  };

  let activeProvider = params.paymentAdapter.providerName;
  let invoiceResult;
  try {
    invoiceResult = await params.paymentAdapter.createInvoice({
      ...baseInvoicePayload,
      callbackUrl: resolvePaymentCallbackUrl(
        cleanBaseUrl,
        params.paymentAdapter.providerName,
      ),
    });
  } catch (primaryErr) {
    const fallback = params.fallbackAdapter ?? null;
    if (fallback && fallback.providerName !== params.paymentAdapter.providerName) {
      console.warn(
        JSON.stringify({
          event: "payment.credit_checkout.failover",
          orderCode,
          primaryProvider: params.paymentAdapter.providerName,
          fallbackProvider: fallback.providerName,
          error: primaryErr instanceof Error ? primaryErr.message : "unknown",
        }),
      );
      try {
        activeProvider = fallback.providerName;
        invoiceResult = await fallback.createInvoice({
          ...baseInvoicePayload,
          callbackUrl: resolvePaymentCallbackUrl(
            cleanBaseUrl,
            fallback.providerName,
          ),
        });
      } catch (fallbackErr) {
        console.error(
          JSON.stringify({
            event: "payment.credit_checkout.gateway_error",
            orderCode,
            provider: fallback.providerName,
            error:
              fallbackErr instanceof Error ? fallbackErr.message : "unknown",
          }),
        );
        return {
          ok: false,
          status: 502,
          code: "PAYMENT_GATEWAY_ERROR",
          message:
            fallbackErr instanceof Error
              ? fallbackErr.message
              : "Gagal membuat tagihan pembelian kredit.",
        };
      }
    } else {
      console.error(
        JSON.stringify({
          event: "payment.credit_checkout.gateway_error",
          orderCode,
          provider: params.paymentAdapter.providerName,
          error: primaryErr instanceof Error ? primaryErr.message : "unknown",
        }),
      );
      return {
        ok: false,
        status: 502,
        code: "PAYMENT_GATEWAY_ERROR",
        message:
          primaryErr instanceof Error
            ? primaryErr.message
            : "Gagal membuat tagihan pembelian kredit.",
      };
    }
  }

  const [created] = await params.db
    .insert(creditOrders)
    .values({
      id: crypto.randomUUID(),
      orderCode,
      userId: params.user.id,
      bundleId: bundle.id,
      creditsAmount: bundle.credits,
      amountIdr: bundle.priceIdr,
      paymentGateway: activeProvider,
      paymentMethod: params.input.method,
      status: "pending",
      gatewayRef: invoiceResult.gatewayRef,
      checkoutUrl: invoiceResult.checkoutUrl,
      paidAt: null,
      rawWebhookJson: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .returning();

  if (!created) {
    return {
      ok: false,
      status: 500,
      code: "CREDIT_ORDER_CREATE_FAILED",
      message: "Gagal menyimpan order pembelian kredit.",
    };
  }

  console.info(
    JSON.stringify({
      event: "payment.credit_checkout.created",
      orderCode: created.orderCode,
      userId: params.user.id,
      bundleId: bundle.id,
      creditsAmount: created.creditsAmount,
      amountIdr: created.amountIdr,
      provider: activeProvider,
    }),
  );

  return {
    ok: true,
    data: {
      orderCode: created.orderCode,
      checkoutUrl: invoiceResult.checkoutUrl,
      gatewayRef: invoiceResult.gatewayRef,
      amountIdr: created.amountIdr,
      creditsAmount: created.creditsAmount,
      status: "pending",
      paymentGateway: created.paymentGateway,
      paymentMethod: created.paymentMethod,
      qrUrl: invoiceResult.qrUrl,
      payCode: invoiceResult.payCode,
      expiredAt: invoiceResult.expiredAt,
    },
  };
}

export async function redeemCreditsForInvitation(params: {
  db: Database;
  rawDb: D1Database;
  user: AuthUser;
  input: z.infer<typeof RedeemCreditsInputSchema>;
  now?: Date;
}): Promise<ServiceResult<RedeemCreditsResultDto>> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();

  const invitation = await findOwnedInvitation(
    params.db,
    params.input.invitationId,
    params.user,
  );
  if (!invitation) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan tidak ditemukan.",
    };
  }

  if (invitation.status === "archived") {
    return {
      ok: false,
      status: 400,
      code: "INVITATION_ARCHIVED",
      message: "Undangan yang sudah diarsipkan tidak dapat diaktifkan kembali.",
    };
  }

  const [plan] = await params.db
    .select()
    .from(plans)
    .where(and(eq(plans.id, params.input.planId), eq(plans.isActive, 1)))
    .limit(1);

  if (!plan) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PLAN",
      message: "Paket langganan tidak tersedia atau tidak aktif.",
    };
  }

  if (plan.creditCost === null || plan.creditCost <= 0) {
    return {
      ok: false,
      status: 400,
      code: "PLAN_NOT_REDEEMABLE_WITH_CREDITS",
      message: "Paket ini belum tersedia untuk penukaran dengan kredit mitra.",
    };
  }

  const creditCost = plan.creditCost;

  // Conditional atomic deduction prevents race-condition double spending
  const deductResult = await params.rawDb
    .prepare(
      `UPDATE users
       SET credit_balance = credit_balance - ?, updated_at = ?
       WHERE id = ? AND credit_balance >= ?`,
    )
    .bind(creditCost, nowIso, invitation.userId, creditCost)
    .run();

  if (Number(deductResult.meta?.changes ?? 0) === 0) {
    return {
      ok: false,
      status: 400,
      code: "INSUFFICIENT_CREDITS",
      message: `Saldo kredit tidak mencukupi. Dibutuhkan ${creditCost} kredit untuk paket ini.`,
    };
  }

  const lifecycle = calculatePaidLifecycle({
    currentStatus: invitation.status,
    currentPublishedAt: invitation.publishedAt,
    currentExpiresAt: invitation.expiresAt,
    durationMonths: plan.durationMonths,
    now,
  });

  const orderId = crypto.randomUUID();
  const orderCode = generateOrderCode(now);
  const ledgerId = crypto.randomUUID();
  const ledgerNote = `Penukaran ${creditCost} kredit untuk ${plan.name} (/u/${invitation.slug})`;

  const updateInvitationStmt = params.rawDb
    .prepare(
      `UPDATE invitations
       SET status = ?, plan_id = ?, published_at = ?, expires_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      lifecycle.status,
      plan.id,
      lifecycle.publishedAt,
      lifecycle.expiresAt,
      nowIso,
      invitation.id,
    );

  const insertZeroRevenueOrderStmt = params.rawDb
    .prepare(
      `INSERT INTO orders
         (id, order_code, user_id, invitation_id, plan_id, order_type, amount_idr, credits_used, promo_code, discount_idr, payment_gateway, payment_method, status, gateway_ref, checkout_url, paid_at, raw_webhook_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, NULL, 0, 'credits', 'CREDITS', 'paid', ?, NULL, ?, NULL, ?, ?)`,
    )
    .bind(
      orderId,
      orderCode,
      invitation.userId,
      invitation.id,
      plan.id,
      lifecycle.orderType,
      creditCost,
      ledgerId,
      nowIso,
      nowIso,
      nowIso,
    );

  const insertLedgerStmt = params.rawDb
    .prepare(
      `INSERT INTO credit_transactions
         (id, user_id, type, delta, balance_after, reference_id, note, created_at)
       SELECT ?, ?, 'redemption', ?, credit_balance, ?, ?, ?
       FROM users
       WHERE id = ?`,
    )
    .bind(
      ledgerId,
      invitation.userId,
      -creditCost,
      invitation.id,
      ledgerNote,
      nowIso,
      invitation.userId,
    );

  try {
    await params.rawDb.batch([
      updateInvitationStmt,
      insertZeroRevenueOrderStmt,
      insertLedgerStmt,
    ]);
  } catch (err) {
    // Compensate credit balance if downstream batch fails
    await params.rawDb
      .prepare(
        `UPDATE users SET credit_balance = credit_balance + ?, updated_at = ? WHERE id = ?`,
      )
      .bind(creditCost, new Date().toISOString(), invitation.userId)
      .run()
      .catch(() => {});
    throw err;
  }

  const [updatedUser] = await params.db
    .select({ creditBalance: users.creditBalance })
    .from(users)
    .where(eq(users.id, invitation.userId))
    .limit(1);

  console.info(
    JSON.stringify({
      event: "credits.redeemed",
      orderCode,
      userId: invitation.userId,
      invitationId: invitation.id,
      planId: plan.id,
      creditsUsed: creditCost,
      remainingCredits: updatedUser?.creditBalance ?? 0,
    }),
  );

  return {
    ok: true,
    data: {
      orderCode,
      invitationStatus: "published",
      expiresAt: lifecycle.expiresAt,
      creditsUsed: creditCost,
      remainingCredits: updatedUser?.creditBalance ?? 0,
    },
  };
}

export async function updateSelfPartnerBranding(params: {
  db: Database;
  user: AuthUser;
  input: PartnerBrandingInput;
  now?: Date;
}): Promise<ServiceResult<SelfPartnerBrandingDto>> {
  const [dbUser] = await params.db
    .select({
      id: users.id,
      role: users.role,
      canSelfCobrand: users.canSelfCobrand,
    })
    .from(users)
    .where(eq(users.id, params.user.id))
    .limit(1);

  if (!dbUser) {
    return {
      ok: false,
      status: 404,
      code: "USER_NOT_FOUND",
      message: "Akun pengguna tidak ditemukan.",
    };
  }

  if (dbUser.canSelfCobrand !== 1 && dbUser.role !== "admin") {
    return {
      ok: false,
      status: 403,
      code: "COBRANDING_LOCKED",
      message:
        "Beli paket bundling kredit mitra terlebih dahulu untuk membuka pengaturan Co-Branding.",
    };
  }

  const nextPartnerName = params.input.partnerName;
  const nextPartnerUrl =
    nextPartnerName === null ? null : (params.input.partnerUrl ?? null);
  const nowIso = (params.now ?? new Date()).toISOString();

  const [updated] = await params.db
    .update(users)
    .set({
      partnerName: nextPartnerName,
      partnerUrl: nextPartnerUrl,
      updatedAt: nowIso,
    })
    .where(eq(users.id, dbUser.id))
    .returning({
      role: users.role,
      partnerName: users.partnerName,
      partnerUrl: users.partnerUrl,
      canSelfCobrand: users.canSelfCobrand,
    });

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "USER_NOT_FOUND",
      message: "Akun pengguna tidak ditemukan.",
    };
  }

  console.info(
    JSON.stringify({
      event: "partner.self_cobranding.updated",
      userId: dbUser.id,
      partnerEnabled: nextPartnerName !== null,
    }),
  );

  return {
    ok: true,
    data: {
      partnerName: updated.partnerName ?? null,
      partnerUrl: updated.partnerUrl ?? null,
      canSelfCobrand: updated.canSelfCobrand === 1 || updated.role === "admin",
    },
  };
}

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { calculatePaidLifecycle } from "@/core/pricing/lifecycle";
import { resolveMostPopularPlanId } from "@/core/pricing/plans";
import {
  evaluatePromoDiscount,
  normalizePromoCode,
  PromoCodeFormatSchema,
} from "@/core/pricing/promo";
import type { Database } from "@/db/client";
import {
  creditBundles,
  creditOrders,
  invitations,
  orders,
  plans,
  promoCodes,
  users,
} from "@/db/schema";
import type { AuthUser, ServiceResult } from "@/services/auth/service";
import { findOwnedInvitation } from "@/services/dashboard/invitations.service";
import {
  buildCreditBundleConfirmationEmail,
  buildPaymentConfirmationEmail,
} from "@/services/email/templates";
import type { EmailProvider } from "@/services/email/types";
import {
  getSupportedPaymentMethodsForProvider,
  SUPPORTED_PAYMENT_METHOD_CODES,
  type PaymentGatewayAdapter,
} from "./types";

export const ValidatePromoInputSchema = z.object({
  planId: z.string().trim().min(1, "Paket langganan wajib dipilih."),
  promoCode: PromoCodeFormatSchema,
});

export const CheckoutInputSchema = z.object({
  invitationId: z.string().min(1, "ID undangan wajib diisi."),
  planId: z.string().min(1, "Paket langganan wajib dipilih."),
  method: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) => SUPPORTED_PAYMENT_METHOD_CODES.includes(v),
      "Metode pembayaran tidak didukung.",
    ),
  promoCode: z
    .union([
      z
        .string()
        .trim()
        .transform((v) => (v.length === 0 ? undefined : normalizePromoCode(v))),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === null ? undefined : v))
    .refine(
      (v) => v === undefined || /^[A-Z0-9_-]{3,32}$/.test(v),
      "Format kode voucher tidak valid.",
    ),
});

export interface OrderDto {
  id: string;
  orderCode: string;
  userId: string;
  invitationId: string;
  invitationSlug: string;
  invitationStatus: "draft" | "published" | "expired" | "archived";
  invitationExpiresAt: string | null;
  planId: string;
  planName: string;
  planDurationMonths: number;
  orderType: "activation" | "renewal";
  amountIdr: number;
  creditsUsed: number;
  promoCode: string | null;
  discountIdr: number;
  paymentGateway: string;
  paymentMethod: string;
  status: "pending" | "paid" | "expired" | "failed";
  gatewayRef: string | null;
  checkoutUrl: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CheckoutOrderResult {
  order: OrderDto;
  qrUrl?: string;
  payCode?: string;
  feeCustomerIdr: number;
  expiredAt: string;
}

export interface WebhookProcessResult {
  success: true;
  idempotent: boolean;
  orderCode: string;
  status: "paid" | "expired" | "failed";
}

export interface PlanDto {
  id: string;
  name: string;
  priceIdr: number;
  originalPriceIdr: number | null;
  promoLabel: string | null;
  durationMonths: number;
  maxPhotos: number;
  allowCustomMusic: boolean;
  creditCost: number | null;
  isMostPopular: boolean;
}

export interface ValidatePromoPreviewDto {
  promoCode: string;
  originalAmountIdr: number;
  discountIdr: number;
  finalAmountIdr: number;
  description: string;
}

export function generateOrderCode(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `INV-${y}${m}${d}-${suffix}`;
}

export async function listActivePlans(db: Database): Promise<PlanDto[]> {
  const [rows, paidCountRows] = await Promise.all([
    db
      .select()
      .from(plans)
      .where(eq(plans.isActive, 1))
      .orderBy(asc(plans.priceIdr), asc(plans.durationMonths), asc(plans.id)),
    db
      .select({
        planId: orders.planId,
        paidCount: sql<number>`COUNT(*)`,
      })
      .from(orders)
      .where(eq(orders.status, "paid"))
      .groupBy(orders.planId),
  ]);

  const paidCountByPlan = new Map<string, number>();
  for (const row of paidCountRows) {
    paidCountByPlan.set(row.planId, Number(row.paidCount ?? 0));
  }

  const mostPopularPlanId = resolveMostPopularPlanId(
    rows.map((row) => ({
      id: row.id,
      priceIdr: row.priceIdr,
      durationMonths: row.durationMonths,
      isActive: row.isActive,
      paidCount: paidCountByPlan.get(row.id) ?? 0,
    })),
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    priceIdr: row.priceIdr,
    originalPriceIdr: row.originalPriceIdr ?? null,
    promoLabel: row.promoLabel ?? null,
    durationMonths: row.durationMonths,
    maxPhotos: row.maxPhotos,
    allowCustomMusic: row.allowCustomMusic === 1,
    creditCost: row.creditCost ?? null,
    isMostPopular: row.id === mostPopularPlanId,
  }));
}

export async function validatePromoForPlan(params: {
  db: Database;
  planId: string;
  promoCode: string;
  now?: Date;
}): Promise<ServiceResult<ValidatePromoPreviewDto>> {
  const [plan] = await params.db
    .select()
    .from(plans)
    .where(and(eq(plans.id, params.planId), eq(plans.isActive, 1)))
    .limit(1);

  if (!plan) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PLAN",
      message: "Paket langganan tidak tersedia atau tidak aktif.",
    };
  }

  const cleanCode = normalizePromoCode(params.promoCode);
  const [promoRow] = await params.db
    .select()
    .from(promoCodes)
    .where(eq(promoCodes.code, cleanCode))
    .limit(1);

  const evaluation = evaluatePromoDiscount({
    planPriceIdr: plan.priceIdr,
    promo: promoRow ?? null,
    now: params.now,
  });

  if (!evaluation.ok) {
    return {
      ok: false,
      status: 400,
      code: evaluation.code,
      message: evaluation.message,
    };
  }

  return {
    ok: true,
    data: {
      promoCode: evaluation.promoCode,
      originalAmountIdr: evaluation.originalAmountIdr,
      discountIdr: evaluation.discountIdr,
      finalAmountIdr: evaluation.finalAmountIdr,
      description: evaluation.description,
    },
  };
}

export function resolvePaymentCallbackUrl(
  baseUrl: string,
  providerName: PaymentGatewayAdapter["providerName"],
): string {
  const cleanBaseUrl = baseUrl.replace(/\/+$/, "");
  if (providerName === "fintar") {
    return `${cleanBaseUrl}/api/payments/webhooks/fintar`;
  }
  return `${cleanBaseUrl}/api/payments/webhooks/tripay`;
}

export async function createCheckoutOrder(params: {
  db: Database;
  paymentAdapter: PaymentGatewayAdapter;
  fallbackAdapter?: PaymentGatewayAdapter | null;
  user: AuthUser;
  input: z.infer<typeof CheckoutInputSchema>;
  baseUrl: string;
  now?: Date;
}): Promise<ServiceResult<CheckoutOrderResult>> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const cleanBaseUrl = params.baseUrl.replace(/\/+$/, "");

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
      status: 409,
      code: "INVITATION_ARCHIVED",
      message: "Undangan yang sudah diarsipkan tidak dapat diaktifkan kembali.",
    };
  }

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

  const lifecyclePreview = calculatePaidLifecycle({
    currentStatus: invitation.status,
    currentPublishedAt: invitation.publishedAt,
    currentExpiresAt: invitation.expiresAt,
    durationMonths: plan.durationMonths,
    now,
  });

  let appliedPromoCode: string | null = null;
  let discountIdr = 0;
  let finalAmountIdr = plan.priceIdr;

  if (params.input.promoCode) {
    const cleanCode = normalizePromoCode(params.input.promoCode);
    const [promoRow] = await params.db
      .select()
      .from(promoCodes)
      .where(eq(promoCodes.code, cleanCode))
      .limit(1);

    const evaluation = evaluatePromoDiscount({
      planPriceIdr: plan.priceIdr,
      promo: promoRow ?? null,
      now,
    });

    if (!evaluation.ok) {
      return {
        ok: false,
        status: 400,
        code: evaluation.code,
        message: evaluation.message,
      };
    }

    appliedPromoCode = evaluation.promoCode;
    discountIdr = evaluation.discountIdr;
    finalAmountIdr = evaluation.finalAmountIdr;
  }

  const orderCode = generateOrderCode(now);
  const expiredTimeUnix = Math.floor(now.getTime() / 1000) + 24 * 60 * 60;
  const returnUrl = `${cleanBaseUrl}/dashboard/orders/${encodeURIComponent(orderCode)}`;
  const baseInvoicePayload = {
    orderCode,
    amountIdr: finalAmountIdr,
    method: params.input.method,
    customerName: params.user.name,
    customerEmail: params.user.email,
    itemName: `${plan.name} (${invitation.slug})`,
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
          event: "payment.checkout.failover",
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
            event: "payment.checkout.gateway_error",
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
              : "Gagal membuat tagihan di payment gateway.",
        };
      }
    } else {
      console.error(
        JSON.stringify({
          event: "payment.checkout.gateway_error",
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
            : "Gagal membuat tagihan di payment gateway.",
      };
    }
  }

  const [createdOrder] = await params.db
    .insert(orders)
    .values({
      id: crypto.randomUUID(),
      orderCode,
      userId: invitation.userId,
      invitationId: invitation.id,
      planId: plan.id,
      orderType: lifecyclePreview.orderType,
      amountIdr: finalAmountIdr,
      creditsUsed: 0,
      promoCode: appliedPromoCode,
      discountIdr,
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

  if (!createdOrder) {
    return {
      ok: false,
      status: 500,
      code: "ORDER_CREATE_FAILED",
      message: "Gagal menyimpan data pesanan.",
    };
  }

  console.info(
    JSON.stringify({
      event: "payment.checkout.created",
      orderCode: createdOrder.orderCode,
      invitationId: invitation.id,
      planId: plan.id,
      orderType: createdOrder.orderType,
      promoCode: createdOrder.promoCode,
      discountIdr: createdOrder.discountIdr,
      amountIdr: createdOrder.amountIdr,
      provider: activeProvider,
      method: params.input.method,
    }),
  );

  return {
    ok: true,
    data: {
      order: {
        id: createdOrder.id,
        orderCode: createdOrder.orderCode,
        userId: createdOrder.userId,
        invitationId: createdOrder.invitationId,
        invitationSlug: invitation.slug,
        invitationStatus: invitation.status,
        invitationExpiresAt: invitation.expiresAt,
        planId: plan.id,
        planName: plan.name,
        planDurationMonths: plan.durationMonths,
        orderType: createdOrder.orderType,
        amountIdr: createdOrder.amountIdr,
        creditsUsed: createdOrder.creditsUsed,
        promoCode: createdOrder.promoCode ?? null,
        discountIdr: createdOrder.discountIdr,
        paymentGateway: createdOrder.paymentGateway,
        paymentMethod: createdOrder.paymentMethod,
        status: createdOrder.status,
        gatewayRef: createdOrder.gatewayRef,
        checkoutUrl: createdOrder.checkoutUrl,
        paidAt: createdOrder.paidAt,
        createdAt: createdOrder.createdAt,
        updatedAt: createdOrder.updatedAt,
      },
      qrUrl: invoiceResult.qrUrl,
      payCode: invoiceResult.payCode,
      feeCustomerIdr: invoiceResult.feeCustomerIdr,
      expiredAt: invoiceResult.expiredAt,
    },
  };
}

export async function getOwnedOrderByCode(params: {
  db: Database;
  orderCode: string;
  user: AuthUser;
}): Promise<ServiceResult<{ order: OrderDto }>> {
  const cleanCode = params.orderCode.trim();
  if (!cleanCode) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_ORDER_CODE",
      message: "Kode order tidak valid.",
    };
  }

  const condition =
    params.user.role === "admin"
      ? eq(orders.orderCode, cleanCode)
      : and(eq(orders.orderCode, cleanCode), eq(orders.userId, params.user.id));

  const [row] = await params.db
    .select({
      order: orders,
      invitationSlug: invitations.slug,
      invitationStatus: invitations.status,
      invitationExpiresAt: invitations.expiresAt,
      planName: plans.name,
      planDurationMonths: plans.durationMonths,
    })
    .from(orders)
    .innerJoin(invitations, eq(orders.invitationId, invitations.id))
    .innerJoin(plans, eq(orders.planId, plans.id))
    .where(condition)
    .limit(1);

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "ORDER_NOT_FOUND",
      message: "Order pembayaran tidak ditemukan.",
    };
  }

  return {
    ok: true,
    data: {
      order: {
        id: row.order.id,
        orderCode: row.order.orderCode,
        userId: row.order.userId,
        invitationId: row.order.invitationId,
        invitationSlug: row.invitationSlug,
        invitationStatus: row.invitationStatus,
        invitationExpiresAt: row.invitationExpiresAt,
        planId: row.order.planId,
        planName: row.planName,
        planDurationMonths: row.planDurationMonths,
        orderType: row.order.orderType,
        amountIdr: row.order.amountIdr,
        creditsUsed: row.order.creditsUsed,
        promoCode: row.order.promoCode ?? null,
        discountIdr: row.order.discountIdr,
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

export async function listUserOrders(
  db: Database,
  user: AuthUser,
): Promise<OrderDto[]> {
  const rows = await db
    .select({
      order: orders,
      invitationSlug: invitations.slug,
      invitationStatus: invitations.status,
      invitationExpiresAt: invitations.expiresAt,
      planName: plans.name,
      planDurationMonths: plans.durationMonths,
    })
    .from(orders)
    .innerJoin(invitations, eq(orders.invitationId, invitations.id))
    .innerJoin(plans, eq(orders.planId, plans.id))
    .where(user.role === "admin" ? undefined : eq(orders.userId, user.id))
    .orderBy(desc(orders.createdAt));

  return rows.map((row) => ({
    id: row.order.id,
    orderCode: row.order.orderCode,
    userId: row.order.userId,
    invitationId: row.order.invitationId,
    invitationSlug: row.invitationSlug,
    invitationStatus: row.invitationStatus,
    invitationExpiresAt: row.invitationExpiresAt,
    planId: row.order.planId,
    planName: row.planName,
    planDurationMonths: row.planDurationMonths,
    orderType: row.order.orderType,
    amountIdr: row.order.amountIdr,
    creditsUsed: row.order.creditsUsed,
    promoCode: row.order.promoCode ?? null,
    discountIdr: row.order.discountIdr,
    paymentGateway: row.order.paymentGateway,
    paymentMethod: row.order.paymentMethod,
    status: row.order.status,
    gatewayRef: row.order.gatewayRef,
    checkoutUrl: row.order.checkoutUrl,
    paidAt: row.order.paidAt,
    createdAt: row.order.createdAt,
    updatedAt: row.order.updatedAt,
  }));
}

export async function processPaymentWebhook(params: {
  db: Database;
  rawDb: D1Database;
  paymentAdapter: PaymentGatewayAdapter;
  emailProvider: EmailProvider;
  rawBody: string;
  headers: Headers;
  baseUrl: string;
  now?: Date;
}): Promise<ServiceResult<WebhookProcessResult>> {
  const isSignatureValid = await params.paymentAdapter.verifyWebhookSignature(
    params.rawBody,
    params.headers,
  );
  if (!isSignatureValid) {
    console.warn(
      JSON.stringify({
        event: "payment.webhook.invalid_signature",
        provider: params.paymentAdapter.providerName,
      }),
    );
    return {
      ok: false,
      status: 401,
      code: "INVALID_SIGNATURE",
      message: "Signature webhook tidak valid.",
    };
  }

  let event;
  try {
    event = params.paymentAdapter.parseWebhook(params.rawBody);
  } catch (err) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_WEBHOOK_PAYLOAD",
      message:
        err instanceof Error ? err.message : "Payload webhook tidak valid.",
    };
  }

  const [order] = await params.db
    .select()
    .from(orders)
    .where(eq(orders.orderCode, event.orderCode))
    .limit(1);

  if (!order) {
    const [creditOrder] = await params.db
      .select()
      .from(creditOrders)
      .where(eq(creditOrders.orderCode, event.orderCode))
      .limit(1);

    if (!creditOrder) {
      return {
        ok: false,
        status: 404,
        code: "ORDER_NOT_FOUND",
        message: `Order ${event.orderCode} tidak ditemukan.`,
      };
    }

    return processCreditOrderWebhook({
      db: params.db,
      rawDb: params.rawDb,
      emailProvider: params.emailProvider,
      creditOrder,
      event,
      baseUrl: params.baseUrl,
      now: params.now,
    });
  }

  // Idempotency guard: already paid orders must return 200 without re-extending or emailing
  if (order.status === "paid") {
    console.info(
      JSON.stringify({
        event: "payment.webhook.idempotent",
        orderCode: order.orderCode,
        status: order.status,
      }),
    );
    return {
      ok: true,
      data: {
        success: true,
        idempotent: true,
        orderCode: order.orderCode,
        status: "paid",
      },
    };
  }

  const now = params.now ?? new Date();
  const nowIso = now.toISOString();

  // Handle non-paid statuses (expired / failed)
  if (event.status !== "paid") {
    if (order.status !== "pending") {
      return {
        ok: true,
        data: {
          success: true,
          idempotent: true,
          orderCode: order.orderCode,
          status: order.status,
        },
      };
    }

    await params.db
      .update(orders)
      .set({
        status: event.status,
        gatewayRef: event.gatewayRef,
        rawWebhookJson: event.rawPayload,
        updatedAt: nowIso,
      })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));

    console.info(
      JSON.stringify({
        event: "payment.webhook.updated_non_paid",
        orderCode: order.orderCode,
        status: event.status,
      }),
    );

    return {
      ok: true,
      data: {
        success: true,
        idempotent: false,
        orderCode: order.orderCode,
        status: event.status,
      },
    };
  }

  // Only pending orders can be activated on payment confirmation
  if (order.status !== "pending") {
    return {
      ok: false,
      status: 409,
      code: "ORDER_ALREADY_FINALIZED",
      message: `Order ${order.orderCode} sudah berstatus ${order.status}.`,
    };
  }

  if (event.amountPaidIdr > 0 && event.amountPaidIdr < order.amountIdr) {
    return {
      ok: false,
      status: 400,
      code: "AMOUNT_MISMATCH",
      message: "Nominal pembayaran lebih kecil dari tagihan pesanan.",
    };
  }

  const [invitation] = await params.db
    .select()
    .from(invitations)
    .where(eq(invitations.id, order.invitationId))
    .limit(1);

  if (!invitation) {
    return {
      ok: false,
      status: 404,
      code: "INVITATION_NOT_FOUND",
      message: "Undangan terkait order tidak ditemukan.",
    };
  }

  if (invitation.status === "archived") {
    return {
      ok: false,
      status: 409,
      code: "INVITATION_ARCHIVED",
      message: "Undangan sudah diarsipkan dan tidak dapat diaktifkan.",
    };
  }

  const [plan] = await params.db
    .select()
    .from(plans)
    .where(eq(plans.id, order.planId))
    .limit(1);

  if (!plan) {
    return {
      ok: false,
      status: 404,
      code: "PLAN_NOT_FOUND",
      message: "Paket order tidak ditemukan.",
    };
  }

  const lifecycle = calculatePaidLifecycle({
    currentStatus: invitation.status,
    currentPublishedAt: invitation.publishedAt,
    currentExpiresAt: invitation.expiresAt,
    durationMonths: plan.durationMonths,
    now,
  });

  const paidAtIso = event.paidAt ?? nowIso;

  // Atomic D1 batch: guard both statements on `orders.status = 'pending'` to prevent race double-activation
  const updateInvitationStmt = params.rawDb
    .prepare(
      `UPDATE invitations
       SET status = ?, plan_id = ?, published_at = ?, expires_at = ?, updated_at = ?
       WHERE id = ?
         AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'pending')`,
    )
    .bind(
      lifecycle.status,
      plan.id,
      lifecycle.publishedAt,
      lifecycle.expiresAt,
      nowIso,
      invitation.id,
      order.id,
    );

  const updateOrderStmt = params.rawDb
    .prepare(
      `UPDATE orders
       SET status = 'paid',
           gateway_ref = ?,
           payment_method = ?,
           paid_at = ?,
           raw_webhook_json = ?,
           updated_at = ?
       WHERE id = ? AND status = 'pending'`,
    )
    .bind(
      event.gatewayRef,
      event.paymentMethod,
      paidAtIso,
      event.rawPayload,
      nowIso,
      order.id,
    );

  const batchStatements = [updateInvitationStmt];

  if (order.promoCode) {
    const updatePromoUsageStmt = params.rawDb
      .prepare(
        `UPDATE promo_codes
         SET used_count = used_count + 1, updated_at = ?
         WHERE code = ?
           AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'pending')`,
      )
      .bind(nowIso, order.promoCode, order.id);
    batchStatements.push(updatePromoUsageStmt);
  }

  batchStatements.push(updateOrderStmt);

  const batchResults = await params.rawDb.batch(batchStatements);

  const orderRowsChanged = Number(
    batchResults[batchStatements.length - 1]?.meta?.changes ?? 0,
  );
  if (orderRowsChanged === 0) {
    return {
      ok: true,
      data: {
        success: true,
        idempotent: true,
        orderCode: order.orderCode,
        status: "paid",
      },
    };
  }

  const [owner] = await params.db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, order.userId))
    .limit(1);

  if (owner) {
    try {
      await params.emailProvider.send(
        buildPaymentConfirmationEmail({
          to: owner.email,
          customerName: owner.name,
          orderCode: order.orderCode,
          orderType: lifecycle.orderType,
          planName: plan.name,
          amountIdr: order.amountIdr,
          paymentMethod: event.paymentMethod,
          invitationSlug: invitation.slug,
          expiresAtIso: lifecycle.expiresAt,
          appBaseUrl: params.baseUrl,
        }),
      );
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "payment.webhook.email_error",
          orderCode: order.orderCode,
          error: err instanceof Error ? err.message : "unknown",
        }),
      );
    }
  }

  console.info(
    JSON.stringify({
      event: "payment.webhook.paid_confirmed",
      orderCode: order.orderCode,
      invitationId: invitation.id,
      orderType: lifecycle.orderType,
      expiresAt: lifecycle.expiresAt,
    }),
  );

  return {
    ok: true,
    data: {
      success: true,
      idempotent: false,
      orderCode: order.orderCode,
      status: "paid",
    },
  };
}

async function processCreditOrderWebhook(params: {
  db: Database;
  rawDb: D1Database;
  emailProvider: EmailProvider;
  creditOrder: typeof creditOrders.$inferSelect;
  event: {
    orderCode: string;
    gatewayRef: string;
    status: "paid" | "expired" | "failed";
    amountPaidIdr: number;
    paymentMethod: string;
    paidAt: string | null;
    rawPayload: string;
  };
  baseUrl: string;
  now?: Date;
}): Promise<ServiceResult<WebhookProcessResult>> {
  const { creditOrder, event } = params;

  if (creditOrder.status === "paid") {
    console.info(
      JSON.stringify({
        event: "payment.credit_webhook.idempotent",
        orderCode: creditOrder.orderCode,
        status: creditOrder.status,
      }),
    );
    return {
      ok: true,
      data: {
        success: true,
        idempotent: true,
        orderCode: creditOrder.orderCode,
        status: "paid",
      },
    };
  }

  const now = params.now ?? new Date();
  const nowIso = now.toISOString();

  if (event.status !== "paid") {
    if (creditOrder.status !== "pending") {
      return {
        ok: true,
        data: {
          success: true,
          idempotent: true,
          orderCode: creditOrder.orderCode,
          status: creditOrder.status,
        },
      };
    }

    await params.db
      .update(creditOrders)
      .set({
        status: event.status,
        gatewayRef: event.gatewayRef,
        rawWebhookJson: event.rawPayload,
        updatedAt: nowIso,
      })
      .where(
        and(eq(creditOrders.id, creditOrder.id), eq(creditOrders.status, "pending")),
      );

    return {
      ok: true,
      data: {
        success: true,
        idempotent: false,
        orderCode: creditOrder.orderCode,
        status: event.status,
      },
    };
  }

  if (creditOrder.status !== "pending") {
    return {
      ok: false,
      status: 409,
      code: "ORDER_ALREADY_FINALIZED",
      message: `Order ${creditOrder.orderCode} sudah berstatus ${creditOrder.status}.`,
    };
  }

  if (event.amountPaidIdr > 0 && event.amountPaidIdr < creditOrder.amountIdr) {
    return {
      ok: false,
      status: 400,
      code: "AMOUNT_MISMATCH",
      message: "Nominal pembayaran lebih kecil dari tagihan pesanan.",
    };
  }

  const [bundle] = await params.db
    .select({ name: creditBundles.name })
    .from(creditBundles)
    .where(eq(creditBundles.id, creditOrder.bundleId))
    .limit(1);

  const bundleName = bundle?.name ?? "Paket Bundling Kredit";
  const paidAtIso = event.paidAt ?? nowIso;
  const ledgerId = crypto.randomUUID();
  const ledgerNote = `Pembelian ${bundleName} (${creditOrder.orderCode})`;

  // Atomic D1 batch: guard every mutation on `credit_orders.status = 'pending'`
  // Automatically unlock self-service partner co-branding (`can_self_cobrand = 1`) on paid bundle purchase.
  const incrementUserBalanceStmt = params.rawDb
    .prepare(
      `UPDATE users
       SET credit_balance = credit_balance + ?,
           can_self_cobrand = 1,
           updated_at = ?
       WHERE id = ?
         AND EXISTS (SELECT 1 FROM credit_orders WHERE id = ? AND status = 'pending')`,
    )
    .bind(
      creditOrder.creditsAmount,
      nowIso,
      creditOrder.userId,
      creditOrder.id,
    );

  const insertLedgerStmt = params.rawDb
    .prepare(
      `INSERT INTO credit_transactions
         (id, user_id, type, delta, balance_after, reference_id, note, created_at)
       SELECT ?, ?, 'bundle_purchase', ?, credit_balance, ?, ?, ?
       FROM users
       WHERE id = ?
         AND EXISTS (SELECT 1 FROM credit_orders WHERE id = ? AND status = 'pending')`,
    )
    .bind(
      ledgerId,
      creditOrder.userId,
      creditOrder.creditsAmount,
      creditOrder.orderCode,
      ledgerNote,
      nowIso,
      creditOrder.userId,
      creditOrder.id,
    );

  const markOrderPaidStmt = params.rawDb
    .prepare(
      `UPDATE credit_orders
       SET status = 'paid',
           gateway_ref = ?,
           payment_method = ?,
           paid_at = ?,
           raw_webhook_json = ?,
           updated_at = ?
       WHERE id = ? AND status = 'pending'`,
    )
    .bind(
      event.gatewayRef,
      event.paymentMethod,
      paidAtIso,
      event.rawPayload,
      nowIso,
      creditOrder.id,
    );

  const batchResults = await params.rawDb.batch([
    incrementUserBalanceStmt,
    insertLedgerStmt,
    markOrderPaidStmt,
  ]);

  const orderRowsChanged = Number(batchResults[2]?.meta?.changes ?? 0);
  if (orderRowsChanged === 0) {
    return {
      ok: true,
      data: {
        success: true,
        idempotent: true,
        orderCode: creditOrder.orderCode,
        status: "paid",
      },
    };
  }

  const [owner] = await params.db
    .select({
      email: users.email,
      name: users.name,
      creditBalance: users.creditBalance,
    })
    .from(users)
    .where(eq(users.id, creditOrder.userId))
    .limit(1);

  if (owner) {
    try {
      await params.emailProvider.send(
        buildCreditBundleConfirmationEmail({
          to: owner.email,
          customerName: owner.name,
          orderCode: creditOrder.orderCode,
          bundleName,
          creditsAmount: creditOrder.creditsAmount,
          amountIdr: creditOrder.amountIdr,
          paymentMethod: event.paymentMethod,
          newBalance: owner.creditBalance,
          appBaseUrl: params.baseUrl,
        }),
      );
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "payment.credit_webhook.email_error",
          orderCode: creditOrder.orderCode,
          error: err instanceof Error ? err.message : "unknown",
        }),
      );
    }
  }

  console.info(
    JSON.stringify({
      event: "payment.credit_webhook.paid_confirmed",
      orderCode: creditOrder.orderCode,
      userId: creditOrder.userId,
      creditsAmount: creditOrder.creditsAmount,
      amountIdr: creditOrder.amountIdr,
    }),
  );

  return {
    ok: true,
    data: {
      success: true,
      idempotent: false,
      orderCode: creditOrder.orderCode,
      status: "paid",
    },
  };
}

import { desc } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role", { enum: ["client", "admin"] }).notNull().default("client"),
  authProvider: text("auth_provider", {
    enum: ["email_password", "google"],
  }).notNull(),
  passwordHash: text("password_hash"),
  googleSub: text("google_sub").unique(),
  partnerName: text("partner_name"),
  partnerUrl: text("partner_url"),
  canSelfCobrand: integer("can_self_cobrand").notNull().default(0),
  creditBalance: integer("credit_balance").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
});

export const passwordResetTokens = sqliteTable(
  "password_reset_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: text("expires_at").notNull(),
    consumedAt: text("consumed_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_password_reset_tokens_user_id").on(table.userId),
  ],
);

export const pendingRegistrations = sqliteTable("pending_registrations", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  otpCodeHash: text("otp_code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const templates = sqliteTable("templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  thumbnailUrl: text("thumbnail_url").notNull(),
  isActive: integer("is_active").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const plans = sqliteTable("plans", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  priceIdr: integer("price_idr").notNull(),
  originalPriceIdr: integer("original_price_idr"),
  promoLabel: text("promo_label"),
  durationMonths: integer("duration_months").notNull(),
  maxPhotos: integer("max_photos").notNull(),
  allowCustomMusic: integer("allow_custom_music").notNull().default(0),
  creditCost: integer("credit_cost"),
  isActive: integer("is_active").notNull().default(1),
});

export const promoCodes = sqliteTable("promo_codes", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  description: text("description").notNull().default(""),
  discountType: text("discount_type", { enum: ["percent", "fixed"] }).notNull(),
  discountValue: integer("discount_value").notNull(),
  maxDiscountIdr: integer("max_discount_idr"),
  minOrderIdr: integer("min_order_idr").notNull().default(0),
  maxUses: integer("max_uses"),
  usedCount: integer("used_count").notNull().default(0),
  startsAt: text("starts_at"),
  expiresAt: text("expires_at"),
  isActive: integer("is_active").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const invitations = sqliteTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    templateId: text("template_id")
      .notNull()
      .references(() => templates.id),
    planId: text("plan_id").references(() => plans.id),
    slug: text("slug").notNull().unique(),
    status: text("status", {
      enum: ["draft", "published", "expired", "archived"],
    })
      .notNull()
      .default("draft"),
    dataJson: text("data_json").notNull(),
    publishedAt: text("published_at"),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_invitations_user_id").on(table.userId),
    index("idx_invitations_status_expires").on(table.status, table.expiresAt),
  ],
);

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    orderCode: text("order_code").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    invitationId: text("invitation_id")
      .notNull()
      .references(() => invitations.id),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id),
    orderType: text("order_type", { enum: ["activation", "renewal"] }).notNull(),
    amountIdr: integer("amount_idr").notNull(),
    creditsUsed: integer("credits_used").notNull().default(0),
    promoCode: text("promo_code"),
    discountIdr: integer("discount_idr").notNull().default(0),
    paymentGateway: text("payment_gateway").notNull(),
    paymentMethod: text("payment_method").notNull(),
    status: text("status", {
      enum: ["pending", "paid", "expired", "failed"],
    })
      .notNull()
      .default("pending"),
    gatewayRef: text("gateway_ref"),
    checkoutUrl: text("checkout_url"),
    paidAt: text("paid_at"),
    rawWebhookJson: text("raw_webhook_json"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_orders_user_id").on(table.userId),
    index("idx_orders_invitation_id").on(table.invitationId),
  ],
);

export const guests = sqliteTable(
  "guests",
  {
    id: text("id").primaryKey(),
    invitationId: text("invitation_id")
      .notNull()
      .references(() => invitations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone"),
    groupLabel: text("group_label"),
    isSent: integer("is_sent").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_guests_invitation_id").on(table.invitationId)],
);

export const rsvps = sqliteTable(
  "rsvps",
  {
    id: text("id").primaryKey(),
    invitationId: text("invitation_id")
      .notNull()
      .references(() => invitations.id, { onDelete: "cascade" }),
    guestName: text("guest_name").notNull(),
    attendance: text("attendance", {
      enum: ["hadir", "tidak_hadir", "ragu"],
    }).notNull(),
    guestCount: integer("guest_count").notNull().default(1),
    message: text("message").notNull().default(""),
    isHidden: integer("is_hidden").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_rsvps_invitation_created").on(
      table.invitationId,
      desc(table.createdAt),
    ),
  ],
);

export const mediaAssets = sqliteTable("media_assets", {
  id: text("id").primaryKey(),
  invitationId: text("invitation_id")
    .notNull()
    .references(() => invitations.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  r2Key: text("r2_key").notNull().unique(),
  assetType: text("asset_type", { enum: ["image", "audio"] }).notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  createdAt: text("created_at").notNull(),
});

export const creditBundles = sqliteTable("credit_bundles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  credits: integer("credits").notNull(),
  priceIdr: integer("price_idr").notNull(),
  originalPriceIdr: integer("original_price_idr"),
  promoLabel: text("promo_label"),
  isActive: integer("is_active").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const creditOrders = sqliteTable(
  "credit_orders",
  {
    id: text("id").primaryKey(),
    orderCode: text("order_code").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    bundleId: text("bundle_id")
      .notNull()
      .references(() => creditBundles.id),
    creditsAmount: integer("credits_amount").notNull(),
    amountIdr: integer("amount_idr").notNull(),
    paymentGateway: text("payment_gateway").notNull(),
    paymentMethod: text("payment_method").notNull(),
    status: text("status", {
      enum: ["pending", "paid", "expired", "failed"],
    })
      .notNull()
      .default("pending"),
    gatewayRef: text("gateway_ref"),
    checkoutUrl: text("checkout_url"),
    paidAt: text("paid_at"),
    rawWebhookJson: text("raw_webhook_json"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_credit_orders_user_id").on(table.userId),
    index("idx_credit_orders_bundle_id").on(table.bundleId),
  ],
);

export const creditTransactions = sqliteTable(
  "credit_transactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type", {
      enum: ["bundle_purchase", "redemption", "admin_adjustment"],
    }).notNull(),
    delta: integer("delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    referenceId: text("reference_id"),
    note: text("note").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_credit_transactions_user_created").on(
      table.userId,
      desc(table.createdAt),
    ),
  ],
);

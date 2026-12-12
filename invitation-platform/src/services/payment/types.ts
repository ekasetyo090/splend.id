export interface CreateInvoiceInput {
  orderCode: string; // Merchant ref unik (contoh: INV-20261209-XXXX)
  amountIdr: number;
  method: string; // Contoh: "QRIS", "BRIVA", "BCAVA"
  customerName: string;
  customerEmail: string;
  itemName: string;
  callbackUrl: string;
  returnUrl: string;
  expiredTimeUnix: number;
}

export type PaymentProviderName = "fintar" | "tripay" | "mock";

export interface CreateInvoiceResult {
  gatewayRef: string; // Reference dari payment gateway
  checkoutUrl: string;
  qrUrl?: string;
  payCode?: string;
  feeCustomerIdr: number;
  expiredAt: string; // ISO 8601
}

export interface ParsedWebhookEvent {
  orderCode: string;
  gatewayRef: string;
  status: "paid" | "expired" | "failed";
  amountPaidIdr: number;
  paymentMethod: string;
  paidAt: string | null;
  rawPayload: string;
}

export interface PaymentGatewayAdapter {
  readonly providerName: PaymentProviderName;
  createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult>;
  verifyWebhookSignature(rawBody: string, headers: Headers): Promise<boolean>;
  parseWebhook(rawBody: string): ParsedWebhookEvent;
}

export interface PaymentMethodInfo {
  code: string;
  name: string;
  group: "QRIS" | "Virtual Account" | "E-Wallet";
  description: string;
}

export const SUPPORTED_PAYMENT_METHODS: readonly PaymentMethodInfo[] = [
  {
    code: "QRIS",
    name: "QRIS (All E-Wallet & Mobile Banking)",
    group: "QRIS",
    description: "Scan QR instan via BCA, Mandiri, GoPay, OVO, DANA, ShopeePay.",
  },
  {
    code: "BRIVA",
    name: "BRI Virtual Account",
    group: "Virtual Account",
    description: "Transfer otomatis via BRImo, ATM BRI, atau Internet Banking.",
  },
  {
    code: "BCAVA",
    name: "BCA Virtual Account",
    group: "Virtual Account",
    description: "Transfer otomatis via myBCA, BCA mobile, atau KlikBCA.",
  },
  {
    code: "MANDIRIVA",
    name: "Mandiri Virtual Account",
    group: "Virtual Account",
    description: "Transfer otomatis via Livin' by Mandiri atau ATM Mandiri.",
  },
  {
    code: "BNIVA",
    name: "BNI Virtual Account",
    group: "Virtual Account",
    description: "Transfer otomatis via BNI Mobile Banking atau ATM BNI.",
  },
  {
    code: "OVO",
    name: "OVO",
    group: "E-Wallet",
    description: "Pembayaran langsung menggunakan saldo OVO.",
  },
  {
    code: "DANA",
    name: "DANA",
    group: "E-Wallet",
    description: "Pembayaran langsung menggunakan saldo DANA.",
  },
  {
    code: "SHOPEEPAY",
    name: "ShopeePay",
    group: "E-Wallet",
    description: "Pembayaran langsung menggunakan aplikasi Shopee / ShopeePay.",
  },
] as const;

export const SUPPORTED_PAYMENT_METHOD_CODES = SUPPORTED_PAYMENT_METHODS.map(
  (m) => m.code,
);

export function getSupportedPaymentMethodsForProvider(
  provider: PaymentProviderName | string,
): readonly PaymentMethodInfo[] {
  const normalized = provider.trim().toLowerCase();
  if (normalized === "fintar") {
    return SUPPORTED_PAYMENT_METHODS.filter(
      (m) => m.group === "QRIS" || m.group === "Virtual Account",
    );
  }
  return SUPPORTED_PAYMENT_METHODS;
}

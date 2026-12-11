import { useState, type SyntheticEvent } from "react";
import type { InvitationDto } from "@/services/dashboard/invitations.service";
import type {
  CheckoutOrderResult,
  PlanDto,
  ValidatePromoPreviewDto,
} from "@/services/payment/payment.service";
import { SUPPORTED_PAYMENT_METHODS } from "@/services/payment/types";

interface CheckoutModalProps {
  invitation: InvitationDto;
  plans: PlanDto[];
  defaultPlanId?: string;
  onClose: () => void;
}

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

export default function CheckoutModal({
  invitation,
  plans,
  defaultPlanId,
  onClose,
}: CheckoutModalProps) {
  const initialPlan =
    plans.find((p) => p.id === defaultPlanId)?.id ??
    plans.find((p) => p.id === invitation.planId)?.id ??
    plans[0]?.id ??
    "";

  const [selectedPlanId, setSelectedPlanId] = useState<string>(initialPlan);
  const [selectedMethod, setSelectedMethod] = useState<string>("QRIS");
  const [promoInput, setPromoInput] = useState<string>("");
  const [appliedPromo, setAppliedPromo] =
    useState<ValidatePromoPreviewDto | null>(null);
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRenewal =
    invitation.status === "published" || invitation.status === "expired";
  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];
  const basePriceIdr = selectedPlan?.priceIdr ?? 0;
  const discountIdr = appliedPromo?.discountIdr ?? 0;
  const finalAmountIdr = appliedPromo?.finalAmountIdr ?? basePriceIdr;

  async function validatePromoForSelectedPlan(
    planId: string,
    rawCode: string,
  ): Promise<void> {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) {
      setPromoError("Masukkan kode voucher terlebih dahulu.");
      return;
    }

    setPromoError(null);
    setApplyingPromo(true);
    try {
      const res = await fetch("/api/payments/validate-promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId,
          promoCode: cleanCode,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: ValidatePromoPreviewDto;
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setAppliedPromo(null);
        setPromoError(body.error?.message ?? "Kode voucher tidak valid.");
        return;
      }
      setAppliedPromo(body.data);
      setPromoInput(body.data.promoCode);
    } catch {
      setPromoError("Gangguan jaringan saat memvalidasi voucher.");
    } finally {
      setApplyingPromo(false);
    }
  }

  function handleSelectPlan(nextPlanId: string) {
    setSelectedPlanId(nextPlanId);
    if (appliedPromo) {
      void validatePromoForSelectedPlan(nextPlanId, appliedPromo.promoCode);
    } else {
      setPromoError(null);
    }
  }

  function handleClearPromo() {
    setAppliedPromo(null);
    setPromoInput("");
    setPromoError(null);
  }

  async function handleCheckoutSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invitationId: invitation.id,
          planId: selectedPlanId,
          method: selectedMethod,
          ...(appliedPromo ? { promoCode: appliedPromo.promoCode } : {}),
        }),
      });

      const body = (await res.json()) as {
        ok: boolean;
        data?: CheckoutOrderResult;
        error?: { message: string };
      };

      if (!res.ok || !body.ok || !body.data) {
        setError(body.error?.message ?? "Gagal membuat transaksi pembayaran.");
        return;
      }

      const targetUrl =
        body.data.order.checkoutUrl ||
        `/dashboard/orders/${encodeURIComponent(body.data.order.orderCode)}`;
      window.location.href = targetUrl;
    } catch {
      setError("Gangguan jaringan saat menghubungi server pembayaran.");
    } finally {
      setSubmitting(false);
    }
  }

  const plansGridClass =
    plans.length <= 1
      ? "mt-2.5 grid grid-cols-1 gap-3"
      : plans.length === 2
        ? "mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2"
        : "mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1816]/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div
        className={`max-h-[92vh] w-full overflow-y-auto border border-[#E6DDD0] bg-white p-6 sm:p-8 ${
          plans.length >= 3 ? "max-w-4xl" : "max-w-2xl"
        }`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E6DDD0] pb-4">
          <div>
            <span className="inline-block rounded-full border border-[#B5935B]/40 bg-[#FAF7F2] px-3 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
              {isRenewal ? "Perpanjangan Masa Aktif" : "Aktivasi & Publikasi"}
            </span>
            <h2
              id="checkout-modal-title"
              className="mt-2 font-serif text-2xl font-medium text-[#1A1816]"
            >
              {isRenewal
                ? "Perpanjang Paket splend.id"
                : "Aktifkan Undangan splend.id"}
            </h2>
            <p className="mt-0.5 text-xs text-[#6B6257]">
              Undangan: <code className="font-mono">/u/{invitation.slug}</code>
              {invitation.expiresAt && (
                <>
                  {" "}
                  • Aktif hingga{" "}
                  {new Date(invitation.expiresAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal checkout"
            className="rounded-full border border-[#E6DDD0] px-3 py-1 text-xs font-semibold text-[#6B6257] transition hover:border-[#B5935B] hover:text-[#1A1816]"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleCheckoutSubmit} className="mt-6 space-y-6">
          {error && (
            <div className="border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          {/* Step 1: Pilih Paket */}
          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
              1. Pilih Paket Masa Aktif
            </span>
            <div className={plansGridClass}>
              {plans.map((plan) => {
                const active = plan.id === selectedPlanId;
                const hasStrikePrice =
                  plan.originalPriceIdr !== null &&
                  plan.originalPriceIdr > plan.priceIdr;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => handleSelectPlan(plan.id)}
                    className={`flex flex-col justify-between border p-4 text-left transition ${
                      active
                        ? "border-[#1A1816] bg-[#FAF7F2] ring-1 ring-[#1A1816]"
                        : "border-[#E6DDD0] bg-white hover:border-[#B5935B]"
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-serif text-xl font-medium text-[#1A1816]">
                          {plan.name}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {plan.promoLabel && (
                            <span className="rounded-full border border-[#B5935B] bg-[#B5935B]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#9E7B42]">
                              {plan.promoLabel}
                            </span>
                          )}
                          {plan.isMostPopular && (
                            <span className="rounded-full border border-[#B5935B]/40 bg-white px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#9E7B42]">
                              PALING POPULER
                            </span>
                          )}
                        </div>
                      </div>
                      {hasStrikePrice && (
                        <p className="mt-1.5 text-xs font-medium text-[#9B9185]">
                          <s>{formatRupiah(plan.originalPriceIdr!)}</s>
                        </p>
                      )}
                      <p className="mt-0.5 font-serif text-2xl font-semibold text-[#1A1816]">
                        {formatRupiah(plan.priceIdr)}
                      </p>
                      <ul className="mt-2.5 space-y-1 text-xs text-[#6B6257]">
                        <li>• Aktif {plan.durationMonths} bulan</li>
                        <li>• Maks {plan.maxPhotos} foto galeri</li>
                        <li>
                          •{" "}
                          {plan.allowCustomMusic
                            ? "Custom musik latar MP3"
                            : "Musik bawaan template"}
                        </li>
                      </ul>
                    </div>
                    <span
                      className={`mt-3 text-xs font-semibold ${
                        active ? "text-[#1A1816]" : "text-[#9B9185]"
                      }`}
                    >
                      {active ? "✓ Paket dipilih" : "Pilih paket ini"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Pilih Metode Pembayaran */}
          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
              2. Pilih Metode Pembayaran
            </span>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SUPPORTED_PAYMENT_METHODS.map((pm) => {
                const active = pm.code === selectedMethod;
                return (
                  <button
                    key={pm.code}
                    type="button"
                    onClick={() => setSelectedMethod(pm.code)}
                    className={`flex items-start justify-between gap-3 border p-3 text-left transition ${
                      active
                        ? "border-[#1A1816] bg-[#FAF7F2] ring-1 ring-[#1A1816]"
                        : "border-[#E6DDD0] bg-white hover:border-[#B5935B]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#1A1816]">
                          {pm.code}
                        </span>
                        <span className="bg-[#F3EDE2] px-1.5 py-0.5 text-[10px] font-medium text-[#6B6257]">
                          {pm.group}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#6B6257]">{pm.name}</p>
                    </div>
                    <span
                      className={`mt-0.5 text-xs font-bold ${
                        active ? "text-[#1A1816]" : "text-[#D4CABD]"
                      }`}
                    >
                      {active ? "●" : "○"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2.5: Kode Voucher */}
          <div>
            <label
              htmlFor="checkout-promo-code"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Punya Kode Voucher?
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id="checkout-promo-code"
                type="text"
                maxLength={32}
                disabled={Boolean(appliedPromo) || applyingPromo}
                value={promoInput}
                onChange={(e) => {
                  setPromoInput(e.target.value.toUpperCase());
                  setPromoError(null);
                }}
                placeholder="Masukkan kode voucher (opsional)"
                className="min-h-[44px] flex-1 border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 font-mono text-sm uppercase text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none disabled:opacity-70"
              />
              {appliedPromo ? (
                <button
                  type="button"
                  onClick={handleClearPromo}
                  className="min-h-[44px] rounded-full border border-rose-200 bg-rose-50 px-5 text-xs font-semibold uppercase tracking-[0.1em] text-rose-700 transition hover:bg-rose-100"
                >
                  Hapus
                </button>
              ) : (
                <button
                  type="button"
                  disabled={applyingPromo || !promoInput.trim() || !selectedPlan}
                  onClick={() =>
                    selectedPlan &&
                    void validatePromoForSelectedPlan(
                      selectedPlan.id,
                      promoInput,
                    )
                  }
                  className="min-h-[44px] rounded-full border border-[#1A1816] bg-white px-5 text-xs font-semibold uppercase tracking-[0.1em] text-[#1A1816] transition hover:bg-[#1A1816] hover:text-[#FAF7F2] disabled:opacity-50"
                >
                  {applyingPromo ? "Memeriksa..." : "Terapkan"}
                </button>
              )}
            </div>
            {promoError && (
              <p role="alert" className="mt-1.5 text-xs text-rose-700">
                {promoError}
              </p>
            )}
            {appliedPromo && (
              <p className="mt-1.5 text-xs text-emerald-800">
                Voucher <strong className="font-mono">{appliedPromo.promoCode}</strong> diterapkan
                {appliedPromo.description ? ` — ${appliedPromo.description}` : ""}.
              </p>
            )}
          </div>

          {/* Summary & Submit */}
          <div className="space-y-4 border border-[#E6DDD0] bg-[#FAF7F2] p-4">
            <div className="space-y-1.5 border-b border-[#E6DDD0] pb-3 text-xs">
              <div className="flex items-center justify-between text-[#6B6257]">
                <span>Harga Paket ({selectedPlan?.name})</span>
                <span className="font-medium text-[#1A1816]">
                  {formatRupiah(basePriceIdr)}
                </span>
              </div>
              {appliedPromo && discountIdr > 0 && (
                <div className="flex items-center justify-between text-emerald-800">
                  <span>
                    Diskon Voucher (<code className="font-mono">{appliedPromo.promoCode}</code>)
                  </span>
                  <span className="font-semibold">
                    -{formatRupiah(discountIdr)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">
                  Total Pembayaran
                </p>
                <p
                  data-testid="checkout-final-amount"
                  className="font-serif text-2xl font-semibold text-[#1A1816]"
                >
                  {selectedPlan ? formatRupiah(finalAmountIdr) : "Rp 0"}
                </p>
                <p className="text-[11px] text-[#6B6257]">
                  {selectedPlan?.name} • Metode {selectedMethod}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full border border-[#E6DDD0] bg-white px-4 py-2.5 text-xs font-medium text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedPlan}
                  className="rounded-full bg-[#1A1816] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
                >
                  {submitting
                    ? "Membuat Invoice..."
                    : `Bayar ${selectedPlan ? formatRupiah(finalAmountIdr) : ""}`}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

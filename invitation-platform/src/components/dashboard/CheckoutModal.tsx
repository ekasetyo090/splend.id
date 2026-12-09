import { useState, type SyntheticEvent } from "react";
import type { InvitationDto } from "@/services/dashboard/invitations.service";
import type {
  CheckoutOrderResult,
  PlanDto,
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
    "plan-6m";

  const [selectedPlanId, setSelectedPlanId] = useState<string>(initialPlan);
  const [selectedMethod, setSelectedMethod] = useState<string>("QRIS");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRenewal =
    invitation.status === "published" || invitation.status === "expired";
  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1816]/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto border border-[#E6DDD0] bg-white p-6 sm:p-8">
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
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {plans.map((plan) => {
                const active = plan.id === selectedPlanId;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`flex flex-col justify-between border p-4 text-left transition ${
                      active
                        ? "border-[#1A1816] bg-[#FAF7F2] ring-1 ring-[#1A1816]"
                        : "border-[#E6DDD0] bg-white hover:border-[#B5935B]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif text-xl font-medium text-[#1A1816]">
                          {plan.name}
                        </span>
                        {plan.durationMonths >= 12 && (
                          <span className="rounded-full border border-[#B5935B]/40 bg-white px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#9E7B42]">
                            Populer
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 font-serif text-2xl font-semibold text-[#1A1816]">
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

          {/* Step 2: Pilih Metode Pembayaran Tripay */}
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

          {/* Summary & Submit */}
          <div className="flex flex-col gap-3 border border-[#E6DDD0] bg-[#FAF7F2] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">
                Total Tagihan
              </p>
              <p className="font-serif text-2xl font-semibold text-[#1A1816]">
                {selectedPlan ? formatRupiah(selectedPlan.priceIdr) : "Rp 0"}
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
                  : `Bayar ${selectedPlan ? formatRupiah(selectedPlan.priceIdr) : ""}`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

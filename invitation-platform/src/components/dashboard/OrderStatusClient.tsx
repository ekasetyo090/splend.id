import { useEffect, useState } from "react";
import type { OrderDto } from "@/services/payment/payment.service";

interface OrderStatusClientProps {
  initialOrder: OrderDto;
  isMockProvider: boolean;
}

const ORDER_STATUS_BADGE: Record<
  OrderDto["status"],
  { label: string; className: string; description: string }
> = {
  pending: {
    label: "Menunggu Pembayaran",
    className: "border-[#E6DDD0] bg-[#F3EDE2] text-[#9E7B42]",
    description:
      "Selesaikan pembayaran Anda sebelum masa berlaku tagihan berakhir. Status akan otomatis diperbarui setelah pembayaran terkonfirmasi.",
  },
  paid: {
    label: "Pembayaran Berhasil",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    description:
      "Pembayaran telah dikonfirmasi. Undangan digital Anda sudah berstatus Published dan siap dibagikan ke tamu.",
  },
  expired: {
    label: "Tagihan Kadaluarsa",
    className: "border-rose-200 bg-rose-50 text-rose-800",
    description:
      "Batas waktu pembayaran untuk tagihan ini telah habis. Silakan buat checkout baru dari dashboard.",
  },
  failed: {
    label: "Pembayaran Gagal",
    className: "border-rose-200 bg-rose-50 text-rose-800",
    description:
      "Transaksi pembayaran gagal diproses. Silakan coba kembali dengan metode pembayaran lain.",
  },
};

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

export default function OrderStatusClient({
  initialOrder,
  isMockProvider,
}: OrderStatusClientProps) {
  const [order, setOrder] = useState<OrderDto>(initialOrder);
  const [refreshing, setRefreshing] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshStatus(silent = false) {
    if (!silent) {
      setRefreshing(true);
      setError(null);
    }
    try {
      const res = await fetch(
        `/api/payments/orders/${encodeURIComponent(order.orderCode)}`,
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { order: OrderDto };
        error?: { message: string };
      };
      if (res.ok && body.ok && body.data) {
        setOrder(body.data.order);
      } else if (!silent) {
        setError(body.error?.message ?? "Gagal memuat status pembayaran.");
      }
    } catch {
      if (!silent) {
        setError("Gangguan jaringan saat memeriksa status order.");
      }
    } finally {
      if (!silent) {
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    if (order.status !== "pending") return;
    const timer = window.setInterval(() => {
      void refreshStatus(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [order.status, order.orderCode]);

  async function handleMockSimulate(status: "PAID" | "EXPIRED") {
    setSimulating(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/payments/mock-complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode: order.orderCode,
          status,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(body.error?.message ?? "Gagal mensimulasikan webhook.");
        return;
      }
      await refreshStatus(false);
      setMessage(
        status === "PAID"
          ? "Simulasi pembayaran berhasil! Undangan kini aktif."
          : "Simulasi tagihan kadaluarsa selesai.",
      );
    } catch {
      setError("Gagal menghubungi endpoint simulasi pembayaran.");
    } finally {
      setSimulating(false);
    }
  }

  const badge = ORDER_STATUS_BADGE[order.status];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <a
          href="/dashboard"
          className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-white px-4 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
        >
          &larr; Kembali ke Dashboard
        </a>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void refreshStatus(false)}
          className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-white px-4 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B] disabled:opacity-50"
        >
          {refreshing ? "Memeriksa..." : "Cek Status Pembayaran"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      )}

      <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-3 border-b border-[#E6DDD0] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
              Invoice Pembayaran
            </p>
            <h1 className="mt-1.5 font-mono text-xl font-bold text-[#1A1816]">
              {order.orderCode}
            </h1>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-3.5 py-1 text-xs font-semibold ${badge.className}`}
          >
            {badge.label}
          </span>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-[#6B6257]">{badge.description}</p>

        <dl className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] p-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">Paket Dipilih</dt>
            <dd className="mt-1 font-semibold text-[#1A1816]">
              {order.planName} ({order.orderType === "renewal" ? "Perpanjangan" : "Aktivasi Baru"})
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">Nominal Pembayaran</dt>
            <dd className="mt-1 font-serif text-xl font-semibold text-[#1A1816]">
              {formatRupiah(order.amountIdr)}
            </dd>
          </div>
          {order.discountIdr > 0 && (
            <div data-testid="order-promo-row" className="sm:col-span-2">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">
                Voucher Diskon Diterapkan
              </dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold text-emerald-800">
                {order.promoCode && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-xs uppercase tracking-wider text-emerald-800">
                    {order.promoCode}
                  </span>
                )}
                <span>Hemat {formatRupiah(order.discountIdr)}</span>
              </dd>
            </div>
          )}
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">Metode Pembayaran</dt>
            <dd className="mt-1 font-semibold text-[#1A1816]">
              {order.paymentMethod}{" "}
              {order.paymentGateway === "mock" ? "(Simulasi Lokal)" : "(Otomatis)"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">Kode Referensi Pembayaran</dt>
            <dd className="mt-1 font-mono text-xs text-[#6B6257]">
              {order.gatewayRef ?? "-"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">Undangan Target</dt>
            <dd className="mt-1 font-semibold text-[#1A1816]">
              /u/{order.invitationSlug}{" "}
              <span className="ml-1 rounded-full border border-[#E6DDD0] bg-[#F3EDE2] px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[#9E7B42]">
                {order.invitationStatus}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">Masa Aktif Undangan</dt>
            <dd className="mt-1 font-semibold text-[#1A1816]">
              {order.invitationExpiresAt
                ? new Date(order.invitationExpiresAt).toLocaleDateString(
                    "id-ID",
                    {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    },
                  )
                : "Belum aktif"}
            </dd>
          </div>
        </dl>

        {/* Pending actions */}
        {order.status === "pending" && (
          <div className="mt-6 space-y-4">
            {order.paymentGateway === "tripay" && order.checkoutUrl && (
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={order.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-full bg-[#1A1816] px-6 py-3 text-sm font-semibold text-[#FAF7F2] transition hover:bg-[#322E2A]"
                >
                  Lanjutkan Pembayaran ↗
                </a>
              </div>
            )}

            {isMockProvider && order.paymentGateway === "mock" && (
              <div className="rounded-xl border border-[#E6DDD0] bg-[#F3EDE2] p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
                  Mode Simulasi Pembayaran Lokal
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#6B6257]">
                  Simulasi pembayaran lokal aktif. Gunakan tombol di bawah untuk menguji pembaruan status pembayaran.
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={() => void handleMockSimulate("PAID")}
                    className="rounded-full bg-[#1A1816] px-4 py-2 text-xs font-semibold text-[#FAF7F2] transition hover:bg-[#322E2A] disabled:opacity-50"
                  >
                    {simulating ? "Memproses..." : "Simulasi Pembayaran Sukses (PAID)"}
                  </button>
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={() => void handleMockSimulate("EXPIRED")}
                    className="rounded-full border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                  >
                    Simulasi Kadaluarsa (EXPIRED)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Paid actions */}
        {order.status === "paid" && (
          <div className="mt-6 flex flex-wrap gap-3 border-t border-[#E6DDD0] pt-6">
            <a
              href={`/u/${order.invitationSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-[#1A1816] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] transition hover:bg-[#322E2A]"
            >
              Lihat Undangan Publik ↗
            </a>
            <a
              href={`/dashboard/invitations/${order.invitationId}/guests`}
              className="rounded-full border border-[#E6DDD0] bg-white px-5 py-2.5 text-sm font-medium text-[#1A1816] transition hover:border-[#B5935B]"
            >
              Kelola Tamu WhatsApp
            </a>
          </div>
        )}
      </section>
    </div>
  );
}

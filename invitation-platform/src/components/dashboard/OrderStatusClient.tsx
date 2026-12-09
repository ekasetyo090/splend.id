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
    className: "border-amber-200 bg-amber-100 text-amber-900",
    description:
      "Selesaikan pembayaran Anda sebelum masa berlaku tagihan berakhir. Status akan otomatis diperbarui setelah pembayaran terkonfirmasi.",
  },
  paid: {
    label: "Pembayaran Berhasil",
    className: "border-emerald-200 bg-emerald-100 text-emerald-900",
    description:
      "Pembayaran telah dikonfirmasi. Undangan digital Anda sudah berstatus Published dan siap dibagikan ke tamu.",
  },
  expired: {
    label: "Tagihan Kadaluarsa",
    className: "border-rose-200 bg-rose-100 text-rose-900",
    description:
      "Batas waktu pembayaran untuk tagihan ini telah habis. Silakan buat checkout baru dari dashboard.",
  },
  failed: {
    label: "Pembayaran Gagal",
    className: "border-rose-200 bg-rose-100 text-rose-900",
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
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a
          href="/dashboard"
          className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          &larr; Kembali ke Dashboard
        </a>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void refreshStatus(false)}
          className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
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

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-stone-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
              Invoice Pembayaran
            </p>
            <h1 className="mt-1 font-mono text-xl font-bold text-stone-900">
              {order.orderCode}
            </h1>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-3.5 py-1 text-xs font-bold ${badge.className}`}
          >
            {badge.label}
          </span>
        </div>

        <p className="mt-4 text-sm text-stone-600">{badge.description}</p>

        <dl className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-stone-500">Paket Dipilih</dt>
            <dd className="mt-0.5 font-semibold text-stone-900">
              {order.planName} ({order.orderType === "renewal" ? "Perpanjangan" : "Aktivasi Baru"})
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">Nominal Pembayaran</dt>
            <dd className="mt-0.5 font-bold text-stone-900">
              {formatRupiah(order.amountIdr)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">Metode &amp; Gateway</dt>
            <dd className="mt-0.5 font-semibold text-stone-900">
              {order.paymentMethod} ({order.paymentGateway.toUpperCase()})
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">Referensi Gateway</dt>
            <dd className="mt-0.5 font-mono text-xs text-stone-700">
              {order.gatewayRef ?? "-"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">Undangan Target</dt>
            <dd className="mt-0.5 font-semibold text-stone-900">
              /u/{order.invitationSlug}{" "}
              <span className="ml-1 rounded bg-stone-200 px-1.5 py-0.5 text-[10px] uppercase text-stone-700">
                {order.invitationStatus}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">Masa Aktif Undangan</dt>
            <dd className="mt-0.5 font-semibold text-stone-900">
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
                  className="inline-flex items-center justify-center rounded-xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-stone-800"
                >
                  Lanjutkan Pembayaran di Tripay ↗
                </a>
              </div>
            )}

            {isMockProvider && order.paymentGateway === "mock" && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                  Mode Simulasi Pembayaran Lokal (MockPaymentAdapter)
                </p>
                <p className="mt-1 text-xs text-amber-800">
                  Gateway pembayaran sedang berjalan dalam mode mock. Gunakan tombol di bawah untuk mensimulasikan callback webhook terverifikasi.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={() => void handleMockSimulate("PAID")}
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {simulating ? "Memproses..." : "Simulasi Pembayaran Sukses (PAID)"}
                  </button>
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={() => void handleMockSimulate("EXPIRED")}
                    className="rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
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
          <div className="mt-6 flex flex-wrap gap-3 border-t border-stone-100 pt-5">
            <a
              href={`/u/${order.invitationSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800"
            >
              Lihat Undangan Publik ↗
            </a>
            <a
              href={`/dashboard/invitations/${order.invitationId}/guests`}
              className="rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
            >
              Kelola Tamu WhatsApp
            </a>
          </div>
        )}
      </section>
    </div>
  );
}

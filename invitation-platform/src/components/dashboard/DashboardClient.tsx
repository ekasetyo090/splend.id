import { useEffect, useState, type SyntheticEvent } from "react";
import { isValidHttpsUrl } from "@/core/schemas/partner";
import { validateSlug } from "@/core/security/slug";
import type { InvitationDto } from "@/services/dashboard/invitations.service";
import type { OrderDto, PlanDto } from "@/services/payment/payment.service";
import type { PaymentMethodInfo } from "@/services/payment/types";
import type { TemplateMetadata } from "@/templates/registry";
import StatusToast, { type StatusToastVariant } from "../ui/StatusToast";
import CheckoutModal from "./CheckoutModal";

import type { UserCreditsOverviewDto } from "@/services/credits/credits.service";
import {
  SUPPORTED_PAYMENT_METHODS,
} from "@/services/payment/types";

interface DashboardClientProps {
  initialInvitations: InvitationDto[];
  templates: TemplateMetadata[];
  plans?: PlanDto[];
  initialOrders?: OrderDto[];
  initialCreditsOverview?: UserCreditsOverviewDto;
  isMockProvider?: boolean;
  availablePaymentMethods?: readonly PaymentMethodInfo[];
  initialTemplateId?: string;
  initialPlanId?: string;
}

const STATUS_BADGE: Record<
  InvitationDto["status"],
  { label: string; className: string }
> = {
  draft: {
    label: "Draft",
    className: "bg-[#FAF7F2]/95 text-[#9E7B42] border-[#B5935B]/50",
  },
  published: {
    label: "Aktif (Published)",
    className: "bg-[#EEF5F0]/95 text-[#24563B] border-[#9AC4AA]",
  },
  expired: {
    label: "Kadaluarsa",
    className: "bg-rose-50/95 text-rose-800 border-rose-200",
  },
  archived: {
    label: "Diarsipkan",
    className: "bg-[#F3EDE2]/95 text-[#6B6257] border-[#E6DDD0]",
  },
};

function sanitizeSlugInput(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/--+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 60);
}

export default function DashboardClient({
  initialInvitations,
  templates,
  plans = [],
  initialOrders = [],
  initialCreditsOverview,
  isMockProvider = false,
  availablePaymentMethods,
  initialTemplateId,
  initialPlanId,
}: DashboardClientProps) {
  const creditPaymentMethods =
    availablePaymentMethods && availablePaymentMethods.length > 0
      ? availablePaymentMethods
      : SUPPORTED_PAYMENT_METHODS;
  const matchedInitialTemplate = templates.find(
    (t) => t.id === initialTemplateId,
  );
  const [items, setItems] = useState<InvitationDto[]>(initialInvitations);
  const [showCreateModal, setShowCreateModal] = useState(
    initialInvitations.length === 0 || Boolean(matchedInitialTemplate),
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    matchedInitialTemplate?.id ?? templates[0]?.id ?? "the-wedding-times",
  );
  const [slug, setSlug] = useState("");
  const [creating, setCreating] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [creditsState, setCreditsState] = useState<UserCreditsOverviewDto>(
    initialCreditsOverview ?? {
      creditBalance: 0,
      canSelfCobrand: false,
      partnerName: null,
      partnerUrl: null,
      bundles: [],
      recentOrders: [],
      transactions: [],
    },
  );
  const [partnerNameInput, setPartnerNameInput] = useState(
    initialCreditsOverview?.partnerName ?? "",
  );
  const [partnerUrlInput, setPartnerUrlInput] = useState(
    initialCreditsOverview?.partnerUrl ?? "",
  );
  const [savingPartner, setSavingPartner] = useState(false);
  const [partnerError, setPartnerError] = useState<string | null>(null);
  const [partnerSuccess, setPartnerSuccess] = useState<string | null>(null);
  const [showBuyCreditsPanel, setShowBuyCreditsPanel] = useState(false);
  const [selectedBundleId, setSelectedBundleId] = useState<string>(
    initialCreditsOverview?.bundles[0]?.id ?? "",
  );
  const [selectedCreditMethod, setSelectedCreditMethod] = useState<string>(
    creditPaymentMethods.find((m) => m.code === "QRIS")?.code ??
      creditPaymentMethods[0]?.code ??
      "QRIS",
  );
  const [buyingCredit, setBuyingCredit] = useState(false);
  const [simulatingOrderCode, setSimulatingOrderCode] = useState<string | null>(
    null,
  );
  const [creditBannerError, setCreditBannerError] = useState<string | null>(
    null,
  );
  const [creditBannerSuccess, setCreditBannerSuccess] = useState<string | null>(
    null,
  );
  const [toast, setToast] = useState<{
    variant: StatusToastVariant;
    message: string;
  } | null>(null);

  function showToast(variant: StatusToastVariant, message: string) {
    setToast({ variant, message });
  }

  useEffect(() => {
    setHydrated(true);
    if (
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("redeemed") === "1"
    ) {
      const msg = "Undangan berhasil diaktifkan menggunakan Kredit Mitra.";
      setCreditBannerSuccess(msg);
      setToast({ variant: "success", message: msg });
    }
  }, []);
  const [checkoutInvitation, setCheckoutInvitation] =
    useState<InvitationDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const templateMap = new Map<string, TemplateMetadata>(
    templates.map((t) => [t.id, t]),
  );
  const slugValidation = slug ? validateSlug(slug) : null;

  async function refreshCreditsOverview() {
    try {
      const res = await fetch("/api/credits/me");
      const body = (await res.json()) as {
        ok: boolean;
        data?: UserCreditsOverviewDto;
      };
      if (res.ok && body.ok && body.data) {
        setCreditsState(body.data);
        setPartnerNameInput(body.data.partnerName ?? "");
        setPartnerUrlInput(body.data.partnerUrl ?? "");
        if (!selectedBundleId && body.data.bundles[0]?.id) {
          setSelectedBundleId(body.data.bundles[0].id);
        }
      }
    } catch {
      // Ignore silent refresh error
    }
  }

  async function handleSavePartnerBranding(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setPartnerError(null);
    setPartnerSuccess(null);

    const cleanName = partnerNameInput.trim();
    const cleanUrl = partnerUrlInput.trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      const msg = "Nama brand mitra wajib 2–80 karakter.";
      setPartnerError(msg);
      showToast("error", msg);
      return;
    }

    if (cleanUrl.length > 0) {
      if (cleanUrl.length > 200 || !isValidHttpsUrl(cleanUrl)) {
        const msg =
          "Link mitra wajib URL https:// yang valid (maks. 200 karakter).";
        setPartnerError(msg);
        showToast("error", msg);
        return;
      }
    }

    setSavingPartner(true);
    try {
      const res = await fetch("/api/dashboard/partner-branding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerName: cleanName,
          partnerUrl: cleanUrl || null,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: {
          partnerName: string | null;
          partnerUrl: string | null;
          canSelfCobrand: boolean;
        };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        const msg =
          body.error?.message ?? "Gagal menyimpan pengaturan Co-Branding.";
        setPartnerError(msg);
        showToast("error", msg);
        return;
      }

      const updated = body.data;
      setCreditsState((prev) => ({
        ...prev,
        partnerName: updated.partnerName,
        partnerUrl: updated.partnerUrl,
        canSelfCobrand: updated.canSelfCobrand,
      }));
      setPartnerNameInput(updated.partnerName ?? "");
      setPartnerUrlInput(updated.partnerUrl ?? "");
      const msg = `Co-Branding "${updated.partnerName}" berhasil disimpan dan aktif di seluruh undangan Anda.`;
      setPartnerSuccess(msg);
      showToast("success", msg);
    } catch {
      const msg = "Gangguan jaringan saat menyimpan Co-Branding.";
      setPartnerError(msg);
      showToast("error", msg);
    } finally {
      setSavingPartner(false);
    }
  }

  async function handleDisablePartnerBranding() {
    setPartnerError(null);
    setPartnerSuccess(null);
    setSavingPartner(true);
    try {
      const res = await fetch("/api/dashboard/partner-branding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerName: null,
          partnerUrl: null,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: {
          partnerName: string | null;
          partnerUrl: string | null;
          canSelfCobrand: boolean;
        };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        const msg = body.error?.message ?? "Gagal menonaktifkan Co-Branding.";
        setPartnerError(msg);
        showToast("error", msg);
        return;
      }

      const updated = body.data;
      setCreditsState((prev) => ({
        ...prev,
        partnerName: updated.partnerName,
        partnerUrl: updated.partnerUrl,
        canSelfCobrand: updated.canSelfCobrand,
      }));
      setPartnerNameInput("");
      setPartnerUrlInput("");
      const msg =
        "Co-Branding dinonaktifkan. Footer undangan kembali menampilkan Dear Cupid standar.";
      setPartnerSuccess(msg);
      showToast("info", msg);
    } catch {
      const msg = "Gangguan jaringan saat menonaktifkan Co-Branding.";
      setPartnerError(msg);
      showToast("error", msg);
    } finally {
      setSavingPartner(false);
    }
  }

  async function handleBuyCreditBundle(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedBundleId) {
      const msg = "Pilih paket bundling kredit terlebih dahulu.";
      setCreditBannerError(msg);
      showToast("error", msg);
      return;
    }
    setCreditBannerError(null);
    setCreditBannerSuccess(null);
    setBuyingCredit(true);

    try {
      const res = await fetch("/api/credits/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bundleId: selectedBundleId,
          method: selectedCreditMethod,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: {
          orderCode: string;
          checkoutUrl: string | null;
          creditsAmount: number;
          amountIdr: number;
        };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        const msg =
          body.error?.message ?? "Gagal membuat invoice pembelian kredit.";
        setCreditBannerError(msg);
        showToast("error", msg);
        return;
      }

      await refreshCreditsOverview();
      if (!isMockProvider && body.data.checkoutUrl) {
        window.location.href = body.data.checkoutUrl;
        return;
      }
      const msg = `Tagihan ${body.data.orderCode} (${body.data.creditsAmount} Kredit) berhasil dibuat. Selesaikan pembayaran untuk menambah saldo.`;
      setCreditBannerSuccess(msg);
      showToast("success", msg);
    } catch {
      const msg = "Gangguan jaringan saat memproses pembelian kredit.";
      setCreditBannerError(msg);
      showToast("error", msg);
    } finally {
      setBuyingCredit(false);
    }
  }

  async function handleMockCompleteCreditOrder(orderCode: string) {
    setCreditBannerError(null);
    setCreditBannerSuccess(null);
    setSimulatingOrderCode(orderCode);
    try {
      const res = await fetch("/api/credits/mock-complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderCode, status: "PAID" }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        const msg =
          body.error?.message ?? "Gagal menyelesaikan simulasi pembayaran kredit.";
        setCreditBannerError(msg);
        showToast("error", msg);
        return;
      }
      await refreshCreditsOverview();
      const msg = `Pembayaran ${orderCode} selesai. Saldo kredit mitra Anda telah bertambah.`;
      setCreditBannerSuccess(msg);
      showToast("success", msg);
    } catch {
      const msg = "Gangguan jaringan saat simulasi pembayaran.";
      setCreditBannerError(msg);
      showToast("error", msg);
    } finally {
      setSimulatingOrderCode(null);
    }
  }

  async function handleCreate(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const check = validateSlug(slug);
    if (!check.valid) {
      setError(check.reason);
      showToast("error", check.reason);
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/dashboard/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: selectedTemplateId,
          slug: check.slug,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { invitation: InvitationDto };
        error?: { message: string };
      };

      if (!res.ok || !body.ok || !body.data) {
        const msg = body.error?.message ?? "Gagal membuat undangan baru.";
        setError(msg);
        showToast("error", msg);
        return;
      }

      window.location.href = `/dashboard/invitations/${body.data.invitation.id}/edit`;
    } catch {
      const msg = "Terjadi gangguan jaringan saat membuat undangan.";
      setError(msg);
      showToast("error", msg);
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteDraft(invitation: InvitationDto) {
    if (invitation.status !== "draft") return;
    if (
      !window.confirm(
        `Hapus draft undangan "${invitation.slug}" beserta semua file media yang terhubung?`,
      )
    ) {
      return;
    }

    setDeletingId(invitation.id);
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/invitations/${invitation.id}`, {
        method: "DELETE",
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        const msg = body.error?.message ?? "Gagal menghapus draft.";
        setError(msg);
        showToast("error", msg);
        return;
      }
      setItems((prev) => prev.filter((item) => item.id !== invitation.id));
      showToast("success", `Draft undangan "${invitation.slug}" berhasil dihapus.`);
    } catch {
      const msg = "Gagal menghubungi server saat menghapus draft.";
      setError(msg);
      showToast("error", msg);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 border-b border-[#E6DDD0] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
            WORKSPACE KLIEN
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-normal tracking-tight text-[#1A1816] sm:text-4xl">
            Undangan Saya
          </h1>
          <p className="mt-1.5 text-sm text-[#6B6257]">
            Kelola edisi desain, data mempelai, daftar tamu WhatsApp, dan ucapan RSVP.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowCreateModal((prev) => !prev);
          }}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#1A1816] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] sm:w-auto"
        >
          {showCreateModal ? "Tutup Form Buat Baru" : "+ Buat Undangan Baru"}
        </button>
      </div>

      <StatusToast
        variant={toast?.variant ?? "info"}
        message={toast?.message ?? null}
        onClose={() => setToast(null)}
      />

      {/* KREDIT MITRA WO BANNER */}
      <section className="border border-[#E6DDD0] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
              SALDO KREDIT MITRA (WO)
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
              <span
                data-testid="dashboard-credit-balance"
                className="font-serif text-3xl font-medium text-[#1A1816]"
              >
                {creditsState.creditBalance} Kredit
              </span>
              <span className="text-xs text-[#6B6257]">
                Tersedia untuk aktivasi atau perpanjangan undangan seketika
              </span>
            </div>
          </div>

          {(creditsState.bundles.length > 0 ||
            creditsState.recentOrders.length > 0 ||
            creditsState.transactions.length > 0) && (
            <button
              type="button"
              onClick={() => setShowBuyCreditsPanel((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#1A1816] bg-[#FAF7F2] px-5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#1A1816] transition hover:bg-[#1A1816] hover:text-[#FAF7F2]"
            >
              {showBuyCreditsPanel
                ? "Tutup Panel Kredit"
                : "Beli Paket Bundling Kredit"}
            </button>
          )}
        </div>

        {creditBannerError && (
          <div className="mt-4 border border-rose-300 border-l-4 border-l-rose-600 bg-[#FFF5F5] px-4 py-2.5 text-xs font-medium text-rose-950">
            {creditBannerError}
          </div>
        )}
        {creditBannerSuccess && (
          <div className="mt-4 border border-emerald-300 border-l-4 border-l-emerald-600 bg-[#F2FBF6] px-4 py-2.5 text-xs font-medium text-emerald-950">
            {creditBannerSuccess}
          </div>
        )}

        {showBuyCreditsPanel && (
          <div className="mt-6 space-y-6 border-t border-[#E6DDD0] pt-6">
            {creditsState.bundles.length > 0 && (
              <form onSubmit={handleBuyCreditBundle} className="space-y-5">
                <div>
                  <h2 className="font-serif text-2xl font-medium text-[#1A1816]">
                    Pilih Paket Bundling Kredit
                  </h2>
                  <p className="mt-1 text-xs text-[#6B6257]">
                    Beli kuota kredit sekaligus untuk memperoleh biaya aktivasi per
                    undangan yang lebih hemat bagi studio &amp; WO Anda.
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {creditsState.bundles.map((bundle) => {
                      const active = bundle.id === selectedBundleId;
                      const perCredit = Math.round(
                        bundle.priceIdr / Math.max(1, bundle.credits),
                      );
                      const hasStrike =
                        bundle.originalPriceIdr !== null &&
                        bundle.originalPriceIdr > bundle.priceIdr;
                      return (
                        <button
                          key={bundle.id}
                          type="button"
                          onClick={() => setSelectedBundleId(bundle.id)}
                          className={`flex flex-col justify-between border p-4 text-left transition ${
                            active
                              ? "border-[#1A1816] bg-[#FAF7F2] ring-1 ring-[#1A1816]"
                              : "border-[#E6DDD0] bg-white hover:border-[#B5935B]"
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-serif text-xl font-medium text-[#1A1816]">
                                {bundle.name}
                              </span>
                              {bundle.promoLabel && (
                                <span className="rounded-full border border-[#B5935B] bg-[#B5935B]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#9E7B42]">
                                  {bundle.promoLabel}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs font-semibold text-[#7A6238]">
                              {bundle.credits} Kredit · ~Rp{" "}
                              {perCredit.toLocaleString("id-ID")} / kredit
                            </p>
                            {hasStrike && (
                              <p className="mt-1.5 text-xs text-[#9B9185]">
                                <s>
                                  Rp{" "}
                                  {bundle.originalPriceIdr!.toLocaleString(
                                    "id-ID",
                                  )}
                                </s>
                              </p>
                            )}
                            <p className="mt-0.5 font-serif text-2xl font-semibold text-[#1A1816]">
                              Rp {bundle.priceIdr.toLocaleString("id-ID")}
                            </p>
                            {bundle.description && (
                              <p className="mt-2 text-xs text-[#6B6257]">
                                {bundle.description}
                              </p>
                            )}
                          </div>
                          <span
                            className={`mt-3 text-xs font-semibold ${
                              active ? "text-[#1A1816]" : "text-[#9B9185]"
                            }`}
                          >
                            {active ? "✓ Bundling dipilih" : "Pilih bundling ini"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Metode Pembayaran
                  </span>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {creditPaymentMethods.map((pm) => {
                      const active = pm.code === selectedCreditMethod;
                      return (
                        <button
                          key={pm.code}
                          type="button"
                          onClick={() => setSelectedCreditMethod(pm.code)}
                          className={`flex items-center justify-between border p-3 text-left transition ${
                            active
                              ? "border-[#1A1816] bg-[#FAF7F2] ring-1 ring-[#1A1816]"
                              : "border-[#E6DDD0] bg-white hover:border-[#B5935B]"
                          }`}
                        >
                          <div>
                            <p className="text-xs font-bold text-[#1A1816]">
                              {pm.code}
                            </p>
                            <p className="text-[11px] text-[#6B6257]">
                              {pm.name}
                            </p>
                          </div>
                          <span className="text-xs font-bold text-[#1A1816]">
                            {active ? "●" : "○"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={buyingCredit || !selectedBundleId}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
                  >
                    {buyingCredit
                      ? "Membuat Tagihan..."
                      : "Beli Paket Kredit"}
                  </button>
                </div>
              </form>
            )}

            {creditsState.recentOrders.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                  Pembelian Bundling Terakhir
                </h3>
                <div className="mt-2.5 space-y-2">
                  {creditsState.recentOrders.map((co) => (
                    <div
                      key={co.id}
                      className="flex flex-col gap-2 border border-[#E6DDD0] bg-[#FAF7F2]/60 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-mono font-semibold text-[#1A1816]">
                          {co.orderCode}
                        </p>
                        <p className="text-[#6B6257]">
                          {co.bundleName} · {co.creditsAmount} Kredit · Rp{" "}
                          {co.amountIdr.toLocaleString("id-ID")} (
                          {co.paymentMethod})
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                            co.status === "paid"
                              ? "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B]"
                              : co.status === "pending"
                                ? "border-[#B5935B]/50 bg-white text-[#9E7B42]"
                                : "border-rose-200 bg-rose-50 text-rose-800"
                          }`}
                        >
                          {co.status}
                        </span>
                        {co.status === "pending" &&
                          !isMockProvider &&
                          co.checkoutUrl && (
                            <a
                              href={co.checkoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-full bg-[#1A1816] px-3 py-1.5 text-[11px] font-semibold text-[#FAF7F2]"
                            >
                              Bayar Sekarang
                            </a>
                          )}
                        {co.status === "pending" && isMockProvider && (
                          <button
                            type="button"
                            disabled={simulatingOrderCode === co.orderCode}
                            onClick={() =>
                              void handleMockCompleteCreditOrder(co.orderCode)
                            }
                            className="rounded-full bg-[#9E7B42] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#866734] disabled:opacity-50"
                          >
                            {simulatingOrderCode === co.orderCode
                              ? "Memproses..."
                              : "Simulasi Bayar Lunas"}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {creditsState.transactions.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                  Riwayat Mutasi Kredit
                </h3>
                <div className="mt-2.5 divide-y divide-[#E6DDD0] border border-[#E6DDD0]">
                  {creditsState.transactions.slice(0, 10).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex flex-col gap-1 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-medium text-[#1A1816]">{tx.note}</p>
                        <p className="text-[11px] text-[#6B6257]">
                          {new Date(tx.createdAt).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                          {tx.referenceId ? ` · Ref: ${tx.referenceId}` : ""}
                        </p>
                      </div>
                      <div className="text-left sm:text-right">
                        <span
                          className={`font-semibold ${
                            tx.delta >= 0
                              ? "text-[#24563B]"
                              : "text-[#9E7B42]"
                          }`}
                        >
                          {tx.delta >= 0 ? `+${tx.delta}` : tx.delta} Kredit
                        </span>
                        <p className="text-[11px] text-[#6B6257]">
                          Sisa: {tx.balanceAfter} Kredit
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* SELF-SERVICE CO-BRANDING MITRA */}
      <section className="border border-[#E6DDD0] bg-white p-5 sm:p-6">
        {creditsState.canSelfCobrand ? (
          <div className="space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
                  PENGATURAN CO-BRANDING MITRA
                </p>
                <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
                  Identitas Brand Studio / WO Anda
                </h2>
                <p className="mt-1 text-xs text-[#6B6257]">
                  Nama studio atau Wedding Organizer Anda otomatis tampil di footer
                  seluruh undangan klien Anda.
                </p>
              </div>
              <span className="inline-flex w-fit rounded-full border border-[#9AC4AA] bg-[#EEF5F0] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#24563B]">
                Akses Co-Branding Aktif
              </span>
            </div>

            {partnerError && (
              <div className="border border-rose-300 border-l-4 border-l-rose-600 bg-[#FFF5F5] px-4 py-2.5 text-xs font-medium text-rose-950">
                {partnerError}
              </div>
            )}
            {partnerSuccess && (
              <div className="border border-emerald-300 border-l-4 border-l-emerald-600 bg-[#F2FBF6] px-4 py-2.5 text-xs font-medium text-emerald-950">
                {partnerSuccess}
              </div>
            )}

            <form
              onSubmit={handleSavePartnerBranding}
              className="grid grid-cols-1 gap-5 lg:grid-cols-12"
            >
              <div className="space-y-4 lg:col-span-7">
                <div>
                  <label
                    htmlFor="self-partner-name"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
                  >
                    Nama Brand WO / Studio (2–80 Karakter)
                  </label>
                  <input
                    id="self-partner-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={partnerNameInput}
                    onChange={(e) => setPartnerNameInput(e.target.value)}
                    placeholder="Contoh: Studio Foto Rina & WO"
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="self-partner-url"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
                  >
                    Link Website / Instagram (Opsional, https://...)
                  </label>
                  <input
                    id="self-partner-url"
                    type="url"
                    maxLength={200}
                    value={partnerUrlInput}
                    onChange={(e) => setPartnerUrlInput(e.target.value)}
                    placeholder="https://instagram.com/studio.anda"
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={savingPartner}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
                  >
                    {savingPartner ? "Menyimpan..." : "Simpan Co-Branding"}
                  </button>
                  {creditsState.partnerName && (
                    <button
                      type="button"
                      disabled={savingPartner}
                      onClick={() => void handleDisablePartnerBranding()}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-rose-200 bg-rose-50 px-5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                    >
                      Nonaktifkan
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-center border border-[#E6DDD0] bg-[#FAF7F2] p-5 text-center lg:col-span-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                  Preview Mini Footer Undangan
                </p>
                <div className="mt-3 border border-[#E6DDD0] bg-white px-4 py-4">
                  <p className="text-[11px] italic text-[#6B6257]">
                    Dipersembahkan oleh
                  </p>
                  <p className="mt-1 font-serif text-xl font-medium text-[#1A1816]">
                    {partnerUrlInput.trim() &&
                    isValidHttpsUrl(partnerUrlInput.trim()) ? (
                      <span className="underline underline-offset-4">
                        {partnerNameInput.trim() || "Nama Brand Anda"}
                      </span>
                    ) : (
                      partnerNameInput.trim() || "Nama Brand Anda"
                    )}
                  </p>
                  <p className="mt-1.5 text-[11px] text-[#6B6257]">
                    Powered by{" "}
                    <strong className="text-[#1A1816]">Dear Cupid</strong>
                  </p>
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
                CO-BRANDING MITRA (TERKUNCI)
              </p>
              <h2 className="mt-1 font-serif text-xl font-medium text-[#1A1816]">
                Tampilkan Nama Brand Studio / WO di Footer Undangan
              </h2>
              <p className="mt-1 text-xs text-[#6B6257]">
                Beli paket bundling kredit mitra untuk otomatis membuka fitur
                Co-Branding sehingga seluruh undangan klien Anda menampilkan nama
                brand Anda bersama Dear Cupid.
              </p>
            </div>
            {creditsState.bundles.length > 0 && !showBuyCreditsPanel && (
              <button
                type="button"
                onClick={() => setShowBuyCreditsPanel(true)}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border border-[#B5935B] bg-[#FAF7F2] px-5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#9E7B42] transition hover:border-[#1A1816] hover:text-[#1A1816]"
              >
                Beli Paket Bundling
              </button>
            )}
          </div>
        )}
      </section>

      {showCreateModal && (
        <section className="border border-[#E6DDD0] bg-white p-6 sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
            EDISI BARU
          </p>
          <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
            Buat Undangan Digital Baru
          </h2>
          <p className="mt-1 text-sm text-[#6B6257]">
            Pilih salah satu dari 6 template kurasi di bawah ini. Anda dapat
            mengganti template kapan saja tanpa mengetik ulang data.
          </p>

          <form
            onSubmit={handleCreate}
            data-hydrated={hydrated ? "true" : "false"}
            className="mt-6 space-y-6"
          >
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                1. Pilih Template
              </span>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {templates.map((tpl) => {
                  const selected = tpl.id === selectedTemplateId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`flex flex-col overflow-hidden border text-left transition ${
                        selected
                          ? "border-[#1A1816] bg-[#FAF7F2] ring-1 ring-[#1A1816]"
                          : "border-[#E6DDD0] bg-white hover:border-[#B5935B]"
                      }`}
                    >
                      <div className="aspect-[16/10] w-full overflow-hidden border-b border-[#E6DDD0] bg-[#F3EDE2]">
                        <img
                          src={tpl.thumbnailUrl}
                          alt={tpl.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-3.5">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-serif text-lg font-medium text-[#1A1816]">
                              {tpl.name}
                            </span>
                            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9E7B42]">
                              {tpl.category}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-[#6B6257]">
                            {tpl.description}
                          </p>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-[#E6DDD0] pt-2.5 text-xs">
                          <span
                            className={
                              selected
                                ? "font-semibold text-[#1A1816]"
                                : "text-[#9B9185]"
                            }
                          >
                            {selected ? "✓ Dipilih" : "Klik untuk memilih"}
                          </span>
                          <a
                            href={`/demo/${tpl.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(ev) => ev.stopPropagation()}
                            className="font-medium text-[#9E7B42] hover:underline"
                          >
                            Demo ↗
                          </a>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="max-w-lg">
              <label
                htmlFor="create-slug"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                2. Tentukan URL Slug Undangan
              </label>
              <div className="mt-2 flex items-center border border-[#E6DDD0] bg-[#FAF7F2] focus-within:border-[#1A1816] focus-within:bg-white">
                <span className="shrink-0 px-3.5 text-sm text-[#6B6257]">dearcupid.my.id/u/</span>
                <input
                  id="create-slug"
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => setSlug(sanitizeSlugInput(e.target.value))}
                  placeholder="chyntia-rian-2027"
                  className="min-h-[44px] min-w-0 flex-1 bg-transparent py-2.5 pr-3 text-sm text-[#1A1816] focus:outline-none"
                />
              </div>
              {slugValidation && !slugValidation.valid && (
                <p className="mt-1.5 text-xs text-rose-700">
                  {slugValidation.reason}
                </p>
              )}
              <p className="mt-1.5 text-xs text-[#6B6257]">
                Hanya huruf kecil (a-z), angka (0-9), dan tanda hubung (-), 3–60
                karakter.
              </p>
            </div>

            {error && (
              <div
                data-testid="create-invitation-inline-error"
                className="border border-rose-300 border-l-4 border-l-rose-600 bg-[#FFF5F5] px-4 py-3 text-sm font-medium text-rose-950"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
              <button
                type="submit"
                disabled={creating || !slug || !hydrated}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
              >
                {creating ? "Membuat Draft..." : "Buat & Buka Editor"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-white px-5 py-2.5 text-xs font-medium text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
              >
                Batal
              </button>
            </div>
          </form>
        </section>
      )}

      {items.length === 0 ? (
        <div className="border border-dashed border-[#D8CBB8] bg-white p-12 text-center">
          <p className="font-serif text-2xl font-normal text-[#1A1816]">
            Belum ada undangan yang dibuat.
          </p>
          <p className="mt-1.5 text-sm text-[#6B6257]">
            Klik tombol &ldquo;+ Buat Undangan Baru&rdquo; di atas untuk mulai
            membuat undangan digital pertama Anda.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map((inv) => {
            const tpl = templateMap.get(inv.templateId);
            const badge = STATUS_BADGE[inv.status];
            const pairName = `${inv.data.couple.bride.nickName} & ${inv.data.couple.groom.nickName}`;

            return (
              <article
                key={inv.id}
                className="flex flex-col overflow-hidden border border-[#E6DDD0] bg-white p-3 transition hover:border-[#B5935B]"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden border border-[#E6DDD0] bg-[#F3EDE2]">
                  <img
                    src={
                      tpl?.thumbnailUrl ??
                      "/templates/the-wedding-times/thumbnail.png"
                    }
                    alt={tpl?.name ?? inv.templateId}
                    className="h-full w-full object-cover"
                  />
                  <span
                    className={`absolute top-2.5 left-2.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between px-2 pt-4 pb-2">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#9E7B42]">
                      {tpl?.name ?? inv.templateId}
                    </p>
                    <h3 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
                      {pairName}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-[#6B6257]">
                      /u/{inv.slug}
                    </p>
                    {inv.expiresAt && (
                      <p className="mt-2 text-xs text-[#6B6257]">
                        Aktif hingga:{" "}
                        {new Date(inv.expiresAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2 border-t border-[#E6DDD0] pt-4">
                    <a
                      href={`/dashboard/invitations/${inv.id}/edit`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-[#1A1816] px-3 py-2 text-center text-xs font-medium text-[#FAF7F2] transition hover:bg-[#2F2B27]"
                    >
                      Edit Undangan
                    </a>
                    <a
                      href={`/dashboard/invitations/${inv.id}/guests`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-center text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B] hover:bg-[#F3EDE2]"
                    >
                      Tamu &amp; RSVP
                    </a>
                    <a
                      href={
                        inv.status === "published"
                          ? `/u/${inv.slug}`
                          : `/dashboard/invitations/${inv.id}/preview`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-white px-3.5 py-2 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
                    >
                      {inv.status === "published" ? "Lihat Live" : "Preview"}
                    </a>
                    {plans.length > 0 && inv.status !== "archived" && (
                      <button
                        type="button"
                        onClick={() => setCheckoutInvitation(inv)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#9E7B42] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#866734]"
                      >
                        {inv.status === "draft"
                          ? "Aktifkan Paket & Bayar"
                          : "Perpanjang Masa Aktif"}
                      </button>
                    )}
                    {inv.status === "draft" && (
                      <button
                        type="button"
                        disabled={deletingId === inv.id}
                        onClick={() => handleDeleteDraft(inv)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                      >
                        {deletingId === inv.id ? "..." : "Hapus"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {initialOrders.length > 0 && (
        <section className="border border-[#E6DDD0] bg-white p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
            TRANSAKSI
          </p>
          <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
            Riwayat Pembayaran
          </h2>
          <p className="mt-1 text-xs text-[#6B6257]">
            Klik kode order untuk memeriksa status pembayaran atau menyelesaikan
            tagihan yang tertunda.
          </p>
          <div className="mt-4 w-full overflow-x-auto">
            <table className="block w-full text-left text-xs md:table">
              <thead className="hidden border-b border-[#E6DDD0] text-[#6B6257] md:table-header-group">
                <tr>
                  <th className="py-2.5 pr-4 font-semibold uppercase tracking-wider">Kode Order</th>
                  <th className="py-2.5 pr-4 font-semibold uppercase tracking-wider">Undangan</th>
                  <th className="py-2.5 pr-4 font-semibold uppercase tracking-wider">Paket</th>
                  <th className="py-2.5 pr-4 font-semibold uppercase tracking-wider">Nominal</th>
                  <th className="py-2.5 pr-4 font-semibold uppercase tracking-wider">Metode</th>
                  <th className="py-2.5 pr-4 font-semibold uppercase tracking-wider">Status</th>
                  <th className="py-2.5 font-semibold uppercase tracking-wider">Aksi</th>
                </tr>
              </thead>
              <tbody className="block space-y-3 text-[#1A1816] md:table-row-group md:divide-y md:divide-[#E6DDD0] md:space-y-0">
                {initialOrders.map((ord) => (
                  <tr
                    key={ord.id}
                    className="block rounded-xl border border-[#E6DDD0] bg-[#FAF7F2]/60 p-3.5 md:table-row md:rounded-none md:border-0 md:bg-transparent md:p-0"
                  >
                    <td className="block pb-1 font-mono font-semibold md:table-cell md:py-3 md:pr-4">
                      {ord.orderCode}
                    </td>
                    <td className="block pb-1 md:table-cell md:py-3 md:pr-4">/u/{ord.invitationSlug}</td>
                    <td className="block pb-1 text-[#6B6257] md:table-cell md:py-3 md:pr-4 md:text-[#1A1816]">
                      {ord.planName} ({ord.orderType === "renewal" ? "Perpanjang" : "Aktivasi"})
                    </td>
                    <td className="block pb-1 font-semibold md:table-cell md:py-3 md:pr-4">
                      {ord.creditsUsed > 0
                        ? `${ord.creditsUsed} Kredit`
                        : `Rp ${ord.amountIdr.toLocaleString("id-ID")}`}
                    </td>
                    <td className="block pb-2 md:table-cell md:py-3 md:pr-4">{ord.paymentMethod}</td>
                    <td className="block pb-2.5 md:table-cell md:py-3 md:pr-4">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                          ord.status === "paid"
                            ? "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B]"
                            : ord.status === "pending"
                              ? "border-[#B5935B]/50 bg-[#FAF7F2] text-[#9E7B42]"
                              : "border-rose-200 bg-rose-50 text-rose-800"
                        }`}
                      >
                        {ord.status}
                      </span>
                    </td>
                    <td className="block md:table-cell md:py-3">
                      <a
                        href={`/dashboard/orders/${encodeURIComponent(ord.orderCode)}`}
                        className="inline-flex min-h-[44px] items-center font-semibold text-[#9E7B42] hover:underline md:min-h-0"
                      >
                        Lihat Detail &rarr;
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {checkoutInvitation && plans.length > 0 && (
        <CheckoutModal
          invitation={checkoutInvitation}
          plans={plans}
          availablePaymentMethods={availablePaymentMethods}
          defaultPlanId={initialPlanId}
          creditBalance={creditsState.creditBalance}
          onCreditsUpdated={(nextBalance) => {
            setCreditsState((prev) => ({
              ...prev,
              creditBalance: nextBalance,
            }));
          }}
          onClose={() => setCheckoutInvitation(null)}
        />
      )}
    </div>
  );
}

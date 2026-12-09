import { useEffect, useState, type SyntheticEvent } from "react";
import { validateSlug } from "@/core/security/slug";
import type {
  AdminInvitationDto,
  AdminOrderDto,
  AdminOverviewDto,
  AdminPlanDto,
  AdminTemplateDto,
} from "@/services/admin/admin.service";

type AdminTab = "overview" | "plans" | "templates" | "invitations" | "orders";

interface AdminPanelClientProps {
  initialOverview: AdminOverviewDto;
  initialPlans: AdminPlanDto[];
  initialTemplates: AdminTemplateDto[];
  initialInvitations: AdminInvitationDto[];
  initialOrders: AdminOrderDto[];
}

interface ConfirmDialogState {
  title: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  warning?: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

interface PlanDraft {
  name: string;
  priceIdr: string;
  durationMonths: string;
  maxPhotos: string;
  allowCustomMusic: boolean;
  isActive: boolean;
}

interface OverrideDraft {
  invitation: AdminInvitationDto;
  slug: string;
  status: AdminInvitationDto["status"];
  expiresAtLocal: string;
  clearExpiresAt: boolean;
}

const INVITATION_STATUS_BADGE: Record<
  AdminInvitationDto["status"],
  { label: string; className: string }
> = {
  draft: {
    label: "Draft",
    className: "border-[#B5935B]/50 bg-[#FAF7F2] text-[#9E7B42]",
  },
  published: {
    label: "Aktif (Published)",
    className: "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B]",
  },
  expired: {
    label: "Kadaluarsa",
    className: "border-rose-200 bg-rose-50 text-rose-800",
  },
  archived: {
    label: "Diarsipkan",
    className: "border-[#E6DDD0] bg-[#F3EDE2] text-[#6B6257]",
  },
};

const ORDER_STATUS_BADGE: Record<
  AdminOrderDto["status"],
  { label: string; className: string }
> = {
  pending: {
    label: "Menunggu",
    className: "border-[#B5935B]/50 bg-[#FAF7F2] text-[#9E7B42]",
  },
  paid: {
    label: "Lunas (Paid)",
    className: "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B]",
  },
  expired: {
    label: "Kadaluarsa",
    className: "border-[#E6DDD0] bg-[#F3EDE2] text-[#6B6257]",
  },
  failed: {
    label: "Gagal",
    className: "border-rose-200 bg-rose-50 text-rose-800",
  },
};

const TAB_ITEMS: Array<{ id: AdminTab; label: string }> = [
  { id: "overview", label: "Ringkasan" },
  { id: "plans", label: "Kelola Harga & Paket" },
  { id: "templates", label: "Kelola Template" },
  { id: "invitations", label: "Customer & Undangan" },
  { id: "orders", label: "Daftar Transaksi" },
];

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isoToDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function addMonthsToLocalInput(baseIso: string | null, months: number): string {
  const now = new Date();
  const existing = baseIso ? new Date(baseIso) : null;
  const start =
    existing && !Number.isNaN(existing.getTime()) && existing.getTime() > now.getTime()
      ? existing
      : now;
  const target = new Date(start.getTime());
  target.setMonth(target.getMonth() + months);
  return isoToDatetimeLocalValue(target.toISOString());
}

function buildPlanDraftMap(list: AdminPlanDto[]): Record<string, PlanDraft> {
  const map: Record<string, PlanDraft> = {};
  for (const plan of list) {
    map[plan.id] = {
      name: plan.name,
      priceIdr: String(plan.priceIdr),
      durationMonths: String(plan.durationMonths),
      maxPhotos: String(plan.maxPhotos),
      allowCustomMusic: plan.allowCustomMusic,
      isActive: plan.isActive,
    };
  }
  return map;
}

export default function AdminPanelClient({
  initialOverview,
  initialPlans,
  initialTemplates,
  initialInvitations,
  initialOrders,
}: AdminPanelClientProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [hydrated, setHydrated] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewDto>(initialOverview);
  const [plans, setPlans] = useState<AdminPlanDto[]>(initialPlans);
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanDraft>>(() =>
    buildPlanDraftMap(initialPlans),
  );
  const [templates, setTemplates] =
    useState<AdminTemplateDto[]>(initialTemplates);
  const [templateOrders, setTemplateOrders] = useState<Record<string, string>>(
    () =>
      Object.fromEntries(
        initialTemplates.map((t) => [t.id, String(t.sortOrder)]),
      ),
  );

  const [invitations, setInvitations] =
    useState<AdminInvitationDto[]>(initialInvitations);
  const [invQuery, setInvQuery] = useState("");
  const [invStatusFilter, setInvStatusFilter] = useState<string>("all");
  const [overrideDraft, setOverrideDraft] = useState<OverrideDraft | null>(
    null,
  );

  const [orders, setOrders] = useState<AdminOrderDto[]>(initialOrders);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [orderQuery, setOrderQuery] = useState("");

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] =
    useState<ConfirmDialogState | null>(null);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  function clearBanners() {
    setErrorBanner(null);
    setSuccessBanner(null);
  }

  async function refreshOverview() {
    clearBanners();
    setBusyKey("overview");
    try {
      const res = await fetch("/api/admin/overview");
      const body = (await res.json()) as {
        ok: boolean;
        data?: { overview: AdminOverviewDto };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setErrorBanner(body.error?.message ?? "Gagal memuat ringkasan metrik.");
        return;
      }
      setOverview(body.data.overview);
      setSuccessBanner("Ringkasan metrik berhasil diperbarui.");
    } catch {
      setErrorBanner("Gangguan jaringan saat memuat ringkasan.");
    } finally {
      setBusyKey(null);
    }
  }

  function requestPlanSaveConfirmation(plan: AdminPlanDto) {
    clearBanners();
    const draft = planDrafts[plan.id];
    if (!draft) return;

    const priceIdr = Number(draft.priceIdr);
    const durationMonths = Number(draft.durationMonths);
    const maxPhotos = Number(draft.maxPhotos);

    if (!draft.name.trim()) {
      setErrorBanner("Nama paket tidak boleh kosong.");
      return;
    }
    if (!Number.isInteger(priceIdr) || priceIdr <= 0) {
      setErrorBanner("Harga paket harus berupa bilangan bulat lebih dari 0.");
      return;
    }
    if (!Number.isInteger(durationMonths) || durationMonths < 1) {
      setErrorBanner("Durasi paket minimal 1 bulan.");
      return;
    }
    if (!Number.isInteger(maxPhotos) || maxPhotos < 1) {
      setErrorBanner("Kuota foto minimal 1.");
      return;
    }

    setConfirmDialog({
      title: `Simpan Perubahan ${plan.name}?`,
      subtitle:
        "Pastikan tarif dan kuota paket baru sudah sesuai sebelum diterapkan ke katalog publik.",
      details: [
        { label: "ID Paket", value: plan.id },
        {
          label: "Harga Baru",
          value: `${formatRupiah(priceIdr)} (sebelumnya ${formatRupiah(plan.priceIdr)})`,
        },
        {
          label: "Durasi & Kuota Foto",
          value: `${durationMonths} bulan · Maks ${maxPhotos} foto`,
        },
        {
          label: "Musik Kustom & Status",
          value: `${draft.allowCustomMusic ? "Diizinkan" : "Tidak"} · ${draft.isActive ? "Aktif" : "Nonaktif"}`,
        },
      ],
      warning:
        "Perubahan harga hanya berlaku untuk transaksi baru. Order yang sudah tercatat tetap menyimpan nominal tagihan lama.",
      confirmLabel: "Ya, Simpan Paket",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/plans/${encodeURIComponent(plan.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: draft.name.trim(),
              priceIdr,
              durationMonths,
              maxPhotos,
              allowCustomMusic: draft.allowCustomMusic,
              isActive: draft.isActive,
            }),
          },
        );
        const body = (await res.json()) as {
          ok: boolean;
          data?: { plan: AdminPlanDto };
          error?: { message: string };
        };
        if (!res.ok || !body.ok || !body.data) {
          throw new Error(
            body.error?.message ?? "Gagal memperbarui konfigurasi paket.",
          );
        }
        const updatedPlan = body.data.plan;
        setPlans((prev) =>
          prev.map((item) => (item.id === updatedPlan.id ? updatedPlan : item)),
        );
        setPlanDrafts((prev) => ({
          ...prev,
          [updatedPlan.id]: {
            name: updatedPlan.name,
            priceIdr: String(updatedPlan.priceIdr),
            durationMonths: String(updatedPlan.durationMonths),
            maxPhotos: String(updatedPlan.maxPhotos),
            allowCustomMusic: updatedPlan.allowCustomMusic,
            isActive: updatedPlan.isActive,
          },
        }));
        setSuccessBanner(`Paket "${updatedPlan.name}" berhasil diperbarui.`);
      },
    });
  }

  async function handleUpdateTemplate(
    tpl: AdminTemplateDto,
    patch: { isActive?: boolean; sortOrder?: number },
  ) {
    clearBanners();
    setBusyKey(`tpl-${tpl.id}`);
    try {
      const res = await fetch(
        `/api/admin/templates/${encodeURIComponent(tpl.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { template: AdminTemplateDto };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setErrorBanner(
          body.error?.message ?? "Gagal memperbarui status template.",
        );
        return;
      }
      const updated = body.data.template;
      setTemplates((prev) =>
        prev
          .map((item) => (item.id === updated.id ? updated : item))
          .sort((a, b) => a.sortOrder - b.sortOrder),
      );
      setTemplateOrders((prev) => ({
        ...prev,
        [updated.id]: String(updated.sortOrder),
      }));
      setSuccessBanner(
        `Template "${updated.name}" diperbarui (${updated.isActive ? "Aktif" : "Nonaktif"}, urutan #${updated.sortOrder}).`,
      );
    } catch {
      setErrorBanner("Gangguan jaringan saat memperbarui template.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSearchInvitations(e?: SyntheticEvent<HTMLFormElement>) {
    if (e) e.preventDefault();
    clearBanners();
    setBusyKey("search-invitations");
    try {
      const params = new URLSearchParams();
      if (invQuery.trim()) params.set("q", invQuery.trim());
      if (invStatusFilter !== "all") params.set("status", invStatusFilter);
      const res = await fetch(`/api/admin/invitations?${params.toString()}`);
      const body = (await res.json()) as {
        ok: boolean;
        data?: { invitations: AdminInvitationDto[] };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setErrorBanner(body.error?.message ?? "Gagal mencari undangan.");
        return;
      }
      setInvitations(body.data.invitations);
    } catch {
      setErrorBanner("Gangguan jaringan saat mencari data undangan.");
    } finally {
      setBusyKey(null);
    }
  }

  function openOverrideEditor(inv: AdminInvitationDto) {
    clearBanners();
    setOverrideDraft({
      invitation: inv,
      slug: inv.slug,
      status: inv.status,
      expiresAtLocal: isoToDatetimeLocalValue(inv.expiresAt),
      clearExpiresAt: false,
    });
  }

  function requestOverrideConfirmation(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!overrideDraft) return;
    clearBanners();

    const trimmedSlug = overrideDraft.slug.trim();
    if (trimmedSlug !== overrideDraft.invitation.slug) {
      const check = validateSlug(trimmedSlug);
      if (!check.valid) {
        setErrorBanner(check.reason);
        return;
      }
    }

    let targetExpiresIso: string | null | undefined = undefined;
    if (overrideDraft.clearExpiresAt) {
      targetExpiresIso = null;
    } else if (overrideDraft.expiresAtLocal.trim()) {
      const parsed = new Date(overrideDraft.expiresAtLocal.trim());
      if (Number.isNaN(parsed.getTime())) {
        setErrorBanner("Format tanggal masa aktif tidak valid.");
        return;
      }
      targetExpiresIso = parsed.toISOString();
    }

    const payload: {
      slug?: string;
      status?: AdminInvitationDto["status"];
      expiresAt?: string | null;
    } = {};
    if (trimmedSlug !== overrideDraft.invitation.slug) {
      payload.slug = trimmedSlug;
    }
    if (overrideDraft.status !== overrideDraft.invitation.status) {
      payload.status = overrideDraft.status;
    }
    if (
      targetExpiresIso !== undefined &&
      targetExpiresIso !== overrideDraft.invitation.expiresAt
    ) {
      payload.expiresAt = targetExpiresIso;
    }

    if (
      payload.slug === undefined &&
      payload.status === undefined &&
      payload.expiresAt === undefined
    ) {
      setErrorBanner("Tidak ada perubahan override yang dilakukan.");
      return;
    }

    const targetInv = overrideDraft.invitation;

    setConfirmDialog({
      title: "Konfirmasi Override CS Undangan",
      subtitle: `Tindakan ini akan mengubah data operasional undangan milik ${targetInv.ownerEmail}.`,
      details: [
        { label: "Pemilik", value: `${targetInv.ownerName} (${targetInv.ownerEmail})` },
        {
          label: "Slug Publik",
          value:
            payload.slug !== undefined
              ? `/u/${targetInv.slug} → /u/${payload.slug}`
              : `/u/${targetInv.slug} (tetap)`,
        },
        {
          label: "Status Undangan",
          value:
            payload.status !== undefined
              ? `${targetInv.status} → ${payload.status}`
              : `${targetInv.status} (tetap)`,
        },
        {
          label: "Masa Aktif (expires_at)",
          value:
            payload.expiresAt !== undefined
              ? `${formatDateTime(targetInv.expiresAt)} → ${formatDateTime(payload.expiresAt)}`
              : `${formatDateTime(targetInv.expiresAt)} (tetap)`,
        },
      ],
      warning:
        "Perubahan status ke 'published' akan langsung membuka akses publik /u/[slug], dan perubahan slug mengganti URL undangan yang dibagikan tamu.",
      confirmLabel: "Terapkan Override",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/invitations/${encodeURIComponent(targetInv.id)}/override`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
        );
        const body = (await res.json()) as {
          ok: boolean;
          data?: { invitation: AdminInvitationDto };
          error?: { message: string };
        };
        if (!res.ok || !body.ok || !body.data) {
          throw new Error(
            body.error?.message ?? "Gagal menerapkan override undangan.",
          );
        }
        const updatedInv = body.data.invitation;
        setInvitations((prev) =>
          prev.map((item) => (item.id === updatedInv.id ? updatedInv : item)),
        );
        setOverrideDraft(null);
        setSuccessBanner(
          `Override untuk undangan "/u/${updatedInv.slug}" berhasil diterapkan.`,
        );
      },
    });
  }

  async function handleFilterOrders(
    nextStatus = orderStatusFilter,
    nextQuery = orderQuery,
  ) {
    clearBanners();
    setBusyKey("orders");
    try {
      const params = new URLSearchParams();
      if (nextStatus !== "all") params.set("status", nextStatus);
      if (nextQuery.trim()) params.set("q", nextQuery.trim());
      const res = await fetch(`/api/admin/orders?${params.toString()}`);
      const body = (await res.json()) as {
        ok: boolean;
        data?: { orders: AdminOrderDto[] };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setErrorBanner(
          body.error?.message ?? "Gagal memuat daftar transaksi.",
        );
        return;
      }
      setOrders(body.data.orders);
    } catch {
      setErrorBanner("Gangguan jaringan saat memuat transaksi.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConfirmModalSubmit() {
    if (!confirmDialog) return;
    setConfirmSubmitting(true);
    setErrorBanner(null);
    try {
      await confirmDialog.onConfirm();
      setConfirmDialog(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Gagal menyimpan perubahan.",
      );
      setConfirmDialog(null);
    } finally {
      setConfirmSubmitting(false);
    }
  }

  return (
    <div className="space-y-8" data-hydrated={hydrated ? "true" : "false"}>
      {/* Page Title */}
      <div className="flex flex-col gap-4 border-b border-[#E6DDD0] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
            ADMINISTRATOR ATELIER
          </p>
          <h1 className="mt-1.5 font-serif text-3xl font-normal tracking-tight text-[#1A1816] sm:text-4xl">
            Panel Operasional <em className="italic text-[#9E7B42]">splend.id</em>
          </h1>
          <p className="mt-1.5 text-sm text-[#6B6257]">
            Pantau omzet, kelola tarif paket &amp; katalog template, serta bantu
            pelanggan secara langsung.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshOverview}
          disabled={busyKey === "overview"}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-[#E6DDD0] bg-white px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[#1A1816] transition hover:border-[#B5935B] hover:bg-[#F3EDE2] disabled:opacity-50 sm:w-auto"
        >
          {busyKey === "overview" ? "Memuat..." : "Segarkan Metrik"}
        </button>
      </div>

      {/* Navigation Tabs */}
      <nav
        aria-label="Navigasi Admin Panel"
        className="-mx-1 flex gap-2 overflow-x-auto border-b border-[#E6DDD0] px-1 pb-3"
      >
        {TAB_ITEMS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                clearBanners();
                setActiveTab(tab.id);
              }}
              aria-current={isActive ? "page" : undefined}
              className={`min-h-[44px] shrink-0 rounded-full px-5 text-xs font-semibold uppercase tracking-[0.12em] transition ${
                isActive
                  ? "bg-[#1A1816] text-[#FAF7F2]"
                  : "border border-[#E6DDD0] bg-white text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Alerts */}
      {errorBanner && (
        <div
          role="alert"
          className="border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {errorBanner}
        </div>
      )}
      {successBanner && (
        <div
          role="status"
          className="border border-[#9AC4AA] bg-[#EEF5F0] px-4 py-3 text-sm text-[#24563B]"
        >
          {successBanner}
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <section className="space-y-8" aria-label="Ringkasan Platform">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <article className="border border-[#E6DDD0] bg-white p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                Total Omzet (Paid)
              </p>
              <p className="mt-3 font-serif text-3xl font-semibold text-[#1A1816] sm:text-4xl">
                {formatRupiah(overview.totalRevenueIdr)}
              </p>
              <p className="mt-2 text-xs text-[#6B6257]">
                Akumulasi dari {overview.totalPaidOrders} transaksi lunas
              </p>
            </article>

            <article className="border border-[#E6DDD0] bg-white p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                Total Transaksi Lunas
              </p>
              <p className="mt-3 font-serif text-3xl font-semibold text-[#1A1816] sm:text-4xl">
                {overview.totalPaidOrders}
              </p>
              <p className="mt-2 text-xs text-[#6B6257]">
                Dari total {overview.orders.total} order ({overview.orders.pending}{" "}
                pending)
              </p>
            </article>

            <article className="border border-[#E6DDD0] bg-white p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                Total Pengguna Terdaftar
              </p>
              <p className="mt-3 font-serif text-3xl font-semibold text-[#1A1816] sm:text-4xl">
                {overview.totalUsers}
              </p>
              <p className="mt-2 text-xs text-[#6B6257]">
                Akun klien &amp; administrator di D1
              </p>
            </article>

            <article className="border border-[#E6DDD0] bg-white p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                Undangan Aktif (Published)
              </p>
              <p className="mt-3 font-serif text-3xl font-semibold text-[#1A1816] sm:text-4xl">
                {overview.invitations.published}
              </p>
              <p className="mt-2 text-xs text-[#6B6257]">
                Dari total {overview.invitations.total} undangan dibuat
              </p>
            </article>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="border border-[#E6DDD0] bg-white p-6">
              <h2 className="font-serif text-2xl font-medium text-[#1A1816]">
                Distribusi Status Undangan
              </h2>
              <p className="mt-1 text-xs text-[#6B6257]">
                Siklus hidup undangan dari draft hingga arsip otomatis.
              </p>
              <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ["Draft", overview.invitations.draft],
                    ["Published", overview.invitations.published],
                    ["Expired", overview.invitations.expired],
                    ["Archived", overview.invitations.archived],
                  ] as const
                ).map(([label, val]) => (
                  <div
                    key={label}
                    className="border border-[#E6DDD0] bg-[#FAF7F2] p-4"
                  >
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                      {label}
                    </dt>
                    <dd className="mt-1 font-serif text-2xl font-semibold text-[#1A1816]">
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="border border-[#E6DDD0] bg-white p-6">
              <h2 className="font-serif text-2xl font-medium text-[#1A1816]">
                Ringkasan Status Pembayaran
              </h2>
              <p className="mt-1 text-xs text-[#6B6257]">
                Status invoice Tripay dan simulasi Mock Gateway.
              </p>
              <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ["Paid", overview.orders.paid],
                    ["Pending", overview.orders.pending],
                    ["Expired", overview.orders.expired],
                    ["Failed", overview.orders.failed],
                  ] as const
                ).map(([label, val]) => (
                  <div
                    key={label}
                    className="border border-[#E6DDD0] bg-[#FAF7F2] p-4"
                  >
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                      {label}
                    </dt>
                    <dd className="mt-1 font-serif text-2xl font-semibold text-[#1A1816]">
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: PLANS */}
      {activeTab === "plans" && (
        <section className="space-y-6" aria-label="Kelola Harga dan Paket">
          <div className="border border-[#B5935B]/40 bg-[#F3EDE2]/60 px-4 py-3 text-xs text-[#6B6257]">
            <strong className="text-[#1A1816]">Catatan Integritas Billing:</strong>{" "}
            Mengubah harga atau kuota paket tidak memengaruhi nominal{" "}
            <code className="font-mono">amount_idr</code> pada order transaksi
            yang sudah dibuat sebelumnya.
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {plans.map((plan) => {
              const draft = planDrafts[plan.id] ?? {
                name: plan.name,
                priceIdr: String(plan.priceIdr),
                durationMonths: String(plan.durationMonths),
                maxPhotos: String(plan.maxPhotos),
                allowCustomMusic: plan.allowCustomMusic,
                isActive: plan.isActive,
              };

              return (
                <article
                  key={plan.id}
                  className="border border-[#E6DDD0] bg-white p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E6DDD0] pb-4">
                    <div>
                      <span className="font-mono text-xs text-[#9E7B42]">
                        {plan.id}
                      </span>
                      <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
                        {plan.name}
                      </h2>
                    </div>
                    <span
                      className={`rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                        draft.isActive
                          ? "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B]"
                          : "border-[#E6DDD0] bg-[#F3EDE2] text-[#6B6257]"
                      }`}
                    >
                      {draft.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                        Nama Paket
                      </label>
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, name: e.target.value },
                          }))
                        }
                        className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                        Harga (IDR)
                      </label>
                      <input
                        type="number"
                        min={1}
                        step={1000}
                        value={draft.priceIdr}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, priceIdr: e.target.value },
                          }))
                        }
                        className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                        Durasi (Bulan)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={draft.durationMonths}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: {
                              ...draft,
                              durationMonths: e.target.value,
                            },
                          }))
                        }
                        className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                        Maksimal Foto Galeri
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={draft.maxPhotos}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, maxPhotos: e.target.value },
                          }))
                        }
                        className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col justify-end gap-2.5 pt-1">
                      <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#1A1816]">
                        <input
                          type="checkbox"
                          checked={draft.allowCustomMusic}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                allowCustomMusic: e.target.checked,
                              },
                            }))
                          }
                          className="h-4 w-4 accent-[#1A1816]"
                        />
                        Izinkan Musik Latar Kustom
                      </label>

                      <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#1A1816]">
                        <input
                          type="checkbox"
                          checked={draft.isActive}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({
                              ...prev,
                              [plan.id]: {
                                ...draft,
                                isActive: e.target.checked,
                              },
                            }))
                          }
                          className="h-4 w-4 accent-[#1A1816]"
                        />
                        Tampilkan di Katalog Publik
                      </label>
                    </div>
                  </div>

                  <div className="mt-6 flex justify-end border-t border-[#E6DDD0] pt-4">
                    <button
                      type="button"
                      onClick={() => requestPlanSaveConfirmation(plan)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] sm:w-auto"
                    >
                      Simpan Perubahan Harga
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: TEMPLATES */}
      {activeTab === "templates" && (
        <section className="space-y-6" aria-label="Kelola Template">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {templates.map((tpl) => {
              const orderInput =
                templateOrders[tpl.id] ?? String(tpl.sortOrder);
              const isBusy = busyKey === `tpl-${tpl.id}`;

              return (
                <article
                  key={tpl.id}
                  className="flex flex-col overflow-hidden border border-[#E6DDD0] bg-white"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden border-b border-[#E6DDD0] bg-[#F3EDE2]">
                    <img
                      src={tpl.thumbnailUrl}
                      alt={tpl.name}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                            {tpl.category}
                          </span>
                          <h2 className="mt-0.5 font-serif text-2xl font-medium text-[#1A1816]">
                            {tpl.name}
                          </h2>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                            tpl.isActive
                              ? "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B]"
                              : "border-[#E6DDD0] bg-[#F3EDE2] text-[#6B6257]"
                          }`}
                        >
                          {tpl.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>

                      <p className="mt-2 text-xs leading-relaxed text-[#6B6257]">
                        {tpl.description}
                      </p>
                    </div>

                    <div className="mt-5 space-y-3 border-t border-[#E6DDD0] pt-4">
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                            Urutan Tampil (sort_order)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={9999}
                            value={orderInput}
                            onChange={(e) =>
                              setTemplateOrders((prev) => ({
                                ...prev,
                                [tpl.id]: e.target.value,
                              }))
                            }
                            className="mt-1 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            const parsedOrder = Number(orderInput);
                            if (
                              !Number.isInteger(parsedOrder) ||
                              parsedOrder < 0
                            ) {
                              setErrorBanner(
                                "Urutan tampil harus berupa bilangan bulat >= 0.",
                              );
                              return;
                            }
                            void handleUpdateTemplate(tpl, {
                              sortOrder: parsedOrder,
                            });
                          }}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-white px-4 text-xs font-semibold text-[#1A1816] transition hover:border-[#B5935B] disabled:opacity-50"
                        >
                          Simpan Urutan
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleUpdateTemplate(tpl, {
                              isActive: !tpl.isActive,
                            })
                          }
                          className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full px-4 text-xs font-semibold uppercase tracking-[0.1em] transition disabled:opacity-50 ${
                            tpl.isActive
                              ? "border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                              : "bg-[#1A1816] text-[#FAF7F2] hover:bg-[#2F2B27]"
                          }`}
                        >
                          {tpl.isActive
                            ? "Nonaktifkan Template"
                            : "Aktifkan Template"}
                        </button>

                        <a
                          href={`/demo/${tpl.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-4 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
                        >
                          Demo ↗
                        </a>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 4: INVITATIONS & CS OVERRIDE */}
      {activeTab === "invitations" && (
        <section
          className="space-y-6"
          aria-label="Pencarian Customer dan Undangan"
        >
          <form
            onSubmit={handleSearchInvitations}
            className="flex flex-col gap-3 border border-[#E6DDD0] bg-white p-4 sm:flex-row sm:items-end sm:p-5"
          >
            <div className="flex-1">
              <label
                htmlFor="admin-inv-search"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Cari Slug Undangan atau Email Pemilik
              </label>
              <input
                id="admin-inv-search"
                type="search"
                value={invQuery}
                onChange={(e) => setInvQuery(e.target.value)}
                placeholder="Contoh: andi-siti-2026 atau nama@email.com"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:w-48">
              <label
                htmlFor="admin-inv-status"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Status
              </label>
              <select
                id="admin-inv-status"
                value={invStatusFilter}
                onChange={(e) => setInvStatusFilter(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="expired">Expired</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={busyKey === "search-invitations"}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
            >
              {busyKey === "search-invitations" ? "Mencari..." : "Cari Undangan"}
            </button>
          </form>

          {invitations.length === 0 ? (
            <div className="border border-[#E6DDD0] bg-white p-10 text-center text-sm text-[#6B6257]">
              Tidak ada undangan yang cocok dengan kriteria pencarian.
            </div>
          ) : (
            <div className="space-y-3">
              {invitations.map((inv) => {
                const badge = INVITATION_STATUS_BADGE[inv.status];
                return (
                  <article
                    key={inv.id}
                    className="flex flex-col justify-between gap-4 border border-[#E6DDD0] bg-white p-5 lg:flex-row lg:items-center"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-serif text-xl font-medium text-[#1A1816]">
                          {inv.coupleTitle}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#6B6257]">
                        <span>
                          Slug:{" "}
                          <code className="font-mono text-[#1A1816]">
                            /u/{inv.slug}
                          </code>
                        </span>
                        <span>
                          Pemilik: <strong className="text-[#1A1816]">{inv.ownerName}</strong>{" "}
                          ({inv.ownerEmail})
                        </span>
                        <span>Template: {inv.templateName ?? inv.templateId}</span>
                        <span>Paket: {inv.planName ?? "Belum ada"}</span>
                      </div>
                      <p className="text-xs text-[#6B6257]">
                        Masa Aktif hingga:{" "}
                        <span className="font-medium text-[#1A1816]">
                          {formatDateTime(inv.expiresAt)}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {inv.status === "published" && (
                        <a
                          href={`/u/${inv.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-4 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
                        >
                          Buka Publik ↗
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openOverrideEditor(inv)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-5 text-xs font-semibold uppercase tracking-[0.1em] text-[#FAF7F2] transition hover:bg-[#2F2B27]"
                      >
                        Override CS
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: ORDERS */}
      {activeTab === "orders" && (
        <section className="space-y-6" aria-label="Daftar Transaksi">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleFilterOrders();
            }}
            className="flex flex-col gap-3 border border-[#E6DDD0] bg-white p-4 sm:flex-row sm:items-end sm:p-5"
          >
            <div className="flex-1">
              <label
                htmlFor="admin-order-search"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Cari Order Code / Gateway Ref / Email / Slug
              </label>
              <input
                id="admin-order-search"
                type="search"
                value={orderQuery}
                onChange={(e) => setOrderQuery(e.target.value)}
                placeholder="Contoh: INV-20261209-... atau T12345"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:w-48">
              <label
                htmlFor="admin-order-status"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Filter Status
              </label>
              <select
                id="admin-order-status"
                value={orderStatusFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setOrderStatusFilter(val);
                  void handleFilterOrders(val, orderQuery);
                }}
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="paid">Lunas (Paid)</option>
                <option value="pending">Pending</option>
                <option value="expired">Expired</option>
                <option value="failed">Failed</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={busyKey === "orders"}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
            >
              {busyKey === "orders" ? "Memuat..." : "Terapkan Filter"}
            </button>
          </form>

          {orders.length === 0 ? (
            <div className="border border-[#E6DDD0] bg-white p-10 text-center text-sm text-[#6B6257]">
              Belum ada transaksi yang sesuai filter.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto border border-[#E6DDD0] bg-white lg:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E6DDD0] bg-[#FAF7F2] text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                      <th className="px-4 py-3.5">Order Code &amp; Gateway Ref</th>
                      <th className="px-4 py-3.5">Customer &amp; Undangan</th>
                      <th className="px-4 py-3.5">Paket &amp; Metode</th>
                      <th className="px-4 py-3.5">Nominal</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DDD0]">
                    {orders.map((ord) => {
                      const badge = ORDER_STATUS_BADGE[ord.status];
                      return (
                        <tr key={ord.id} className="hover:bg-[#FAF7F2]/60">
                          <td className="px-4 py-3.5 align-top">
                            <p className="font-mono text-xs font-semibold text-[#1A1816]">
                              {ord.orderCode}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-[#6B6257]">
                              Ref: {ord.gatewayRef ?? "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <p className="text-xs font-semibold text-[#1A1816]">
                              {ord.customerEmail}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-[#6B6257]">
                              /u/{ord.invitationSlug}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 align-top text-xs text-[#1A1816]">
                            <p className="font-medium">{ord.planName}</p>
                            <p className="mt-0.5 text-[11px] text-[#6B6257]">
                              {ord.orderType} · {ord.paymentMethod} (
                              {ord.paymentGateway})
                            </p>
                          </td>
                          <td className="px-4 py-3.5 align-top font-semibold text-[#1A1816]">
                            {formatRupiah(ord.amountIdr)}
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <span
                              className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 align-top text-xs text-[#6B6257]">
                            <p>Buat: {formatDateTime(ord.createdAt)}</p>
                            {ord.paidAt && (
                              <p className="mt-0.5 text-[#24563B]">
                                Lunas: {formatDateTime(ord.paidAt)}
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="space-y-3 lg:hidden">
                {orders.map((ord) => {
                  const badge = ORDER_STATUS_BADGE[ord.status];
                  return (
                    <article
                      key={ord.id}
                      className="space-y-2.5 border border-[#E6DDD0] bg-white p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-xs font-semibold text-[#1A1816]">
                            {ord.orderCode}
                          </p>
                          <p className="font-mono text-[11px] text-[#6B6257]">
                            Gateway Ref: {ord.gatewayRef ?? "—"}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="border-t border-[#E6DDD0] pt-2.5 text-xs text-[#6B6257]">
                        <p className="font-semibold text-[#1A1816]">
                          {formatRupiah(ord.amountIdr)} · {ord.planName}
                        </p>
                        <p className="mt-0.5">
                          {ord.customerEmail} · /u/{ord.invitationSlug}
                        </p>
                        <p className="mt-0.5">
                          {ord.paymentMethod} ({ord.paymentGateway}) ·{" "}
                          {formatDateTime(ord.createdAt)}
                        </p>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* CS OVERRIDE MODAL */}
      {overrideDraft && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#1A1816]/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto border border-[#E6DDD0] bg-white p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-[#E6DDD0] pb-4">
              <div>
                <span className="inline-block rounded-full border border-[#B5935B]/40 bg-[#FAF7F2] px-3 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                  Bantuan CS Manual
                </span>
                <h2
                  id="override-modal-title"
                  className="mt-2 font-serif text-2xl font-medium text-[#1A1816]"
                >
                  Override Undangan Customer
                </h2>
                <p className="mt-0.5 text-xs text-[#6B6257]">
                  Pemilik: {overrideDraft.invitation.ownerName} (
                  {overrideDraft.invitation.ownerEmail})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideDraft(null)}
                className="min-h-[36px] rounded-full border border-[#E6DDD0] px-3 text-xs font-semibold text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
              >
                Tutup
              </button>
            </div>

            <form
              onSubmit={requestOverrideConfirmation}
              className="mt-5 space-y-5"
            >
              <div>
                <label
                  htmlFor="override-slug"
                  className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
                >
                  Slug Publik (/u/slug)
                </label>
                <input
                  id="override-slug"
                  type="text"
                  value={overrideDraft.slug}
                  onChange={(e) =>
                    setOverrideDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            slug: e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9-]+/g, "-"),
                          }
                        : null,
                    )
                  }
                  className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 font-mono text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="override-status"
                  className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
                >
                  Status Undangan
                </label>
                <select
                  id="override-status"
                  value={overrideDraft.status}
                  onChange={(e) =>
                    setOverrideDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            status: e.target
                              .value as AdminInvitationDto["status"],
                          }
                        : null,
                    )
                  }
                  className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                >
                  <option value="draft">draft</option>
                  <option value="published">published</option>
                  <option value="expired">expired</option>
                  <option value="archived">archived</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="override-expires-at"
                  className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
                >
                  Masa Aktif Hingga (expires_at)
                </label>
                <input
                  id="override-expires-at"
                  type="datetime-local"
                  disabled={overrideDraft.clearExpiresAt}
                  value={overrideDraft.expiresAtLocal}
                  onChange={(e) =>
                    setOverrideDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            expiresAtLocal: e.target.value,
                            clearExpiresAt: false,
                          }
                        : null,
                    )
                  }
                  className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none disabled:opacity-50"
                />

                <div className="mt-2.5 flex flex-wrap gap-2">
                  {[
                    { label: "+1 Bulan", months: 1 },
                    { label: "+6 Bulan", months: 6 },
                    { label: "+12 Bulan", months: 12 },
                  ].map((preset) => (
                    <button
                      key={preset.months}
                      type="button"
                      onClick={() =>
                        setOverrideDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                clearExpiresAt: false,
                                status:
                                  prev.status === "draft" ||
                                  prev.status === "expired"
                                    ? "published"
                                    : prev.status,
                                expiresAtLocal: addMonthsToLocalInput(
                                  prev.invitation.expiresAt,
                                  preset.months,
                                ),
                              }
                            : null,
                        )
                      }
                      className="min-h-[36px] rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-3 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
                    >
                      {preset.label}
                    </button>
                  ))}

                  <label className="ml-auto flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[#6B6257]">
                    <input
                      type="checkbox"
                      checked={overrideDraft.clearExpiresAt}
                      onChange={(e) =>
                        setOverrideDraft((prev) =>
                          prev
                            ? { ...prev, clearExpiresAt: e.target.checked }
                            : null,
                        )
                      }
                      className="h-4 w-4 accent-[#1A1816]"
                    />
                    Kosongkan expires_at
                  </label>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2.5 border-t border-[#E6DDD0] pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setOverrideDraft(null)}
                  className="min-h-[44px] rounded-full border border-[#E6DDD0] bg-white px-5 text-xs font-semibold text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27]"
                >
                  Tinjau &amp; Konfirmasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODAL (PRICE CHANGES & CS OVERRIDE) */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1816]/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-confirm-title"
        >
          <div className="w-full max-w-lg border border-[#E6DDD0] bg-white p-6 sm:p-8">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
              KONFIRMASI TINDAKAN ADMIN
            </p>
            <h2
              id="admin-confirm-title"
              className="mt-1.5 font-serif text-2xl font-medium text-[#1A1816]"
            >
              {confirmDialog.title}
            </h2>
            <p className="mt-1.5 text-sm text-[#6B6257]">
              {confirmDialog.subtitle}
            </p>

            <dl className="mt-5 space-y-2.5 border border-[#E6DDD0] bg-[#FAF7F2] p-4 text-xs">
              {confirmDialog.details.map((row) => (
                <div
                  key={row.label}
                  className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4"
                >
                  <dt className="font-semibold text-[#6B6257]">{row.label}</dt>
                  <dd className="font-medium text-[#1A1816] sm:text-right">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>

            {confirmDialog.warning && (
              <div className="mt-4 border border-[#B5935B]/50 bg-[#F3EDE2] px-3.5 py-2.5 text-xs text-[#6B6257]">
                {confirmDialog.warning}
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={confirmSubmitting}
                onClick={() => setConfirmDialog(null)}
                className="min-h-[44px] rounded-full border border-[#E6DDD0] bg-white px-5 text-xs font-semibold text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={confirmSubmitting}
                onClick={handleConfirmModalSubmit}
                className="min-h-[44px] rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
              >
                {confirmSubmitting ? "Menyimpan..." : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

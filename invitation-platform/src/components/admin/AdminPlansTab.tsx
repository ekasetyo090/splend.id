import { useEffect, useState, type SyntheticEvent } from "react";
import type { AdminPlanDto } from "@/services/admin/admin.service";

interface ConfirmDialogRequest {
  title: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  warning?: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

interface AdminPlansTabProps {
  plans: AdminPlanDto[];
  onPlansChange: (nextPlans: AdminPlanDto[]) => void;
  onClearBanners: () => void;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogRequest) => void;
}

interface PlanDraft {
  name: string;
  priceIdr: string;
  originalPriceIdr: string;
  promoLabel: string;
  durationMonths: string;
  maxPhotos: string;
  creditCost: string;
  allowCustomMusic: boolean;
  isActive: boolean;
}

interface NewPlanFormState {
  id: string;
  name: string;
  priceIdr: string;
  originalPriceIdr: string;
  promoLabel: string;
  durationMonths: string;
  maxPhotos: string;
  creditCost: string;
  allowCustomMusic: boolean;
  isActive: boolean;
}

const EMPTY_NEW_PLAN: NewPlanFormState = {
  id: "",
  name: "",
  priceIdr: "59000",
  originalPriceIdr: "",
  promoLabel: "",
  durationMonths: "3",
  maxPhotos: "10",
  creditCost: "",
  allowCustomMusic: false,
  isActive: true,
};

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function buildPlanDraftMap(list: AdminPlanDto[]): Record<string, PlanDraft> {
  const map: Record<string, PlanDraft> = {};
  for (const plan of list) {
    map[plan.id] = {
      name: plan.name,
      priceIdr: String(plan.priceIdr),
      originalPriceIdr:
        plan.originalPriceIdr !== null ? String(plan.originalPriceIdr) : "",
      promoLabel: plan.promoLabel ?? "",
      durationMonths: String(plan.durationMonths),
      maxPhotos: String(plan.maxPhotos),
      creditCost: plan.creditCost !== null ? String(plan.creditCost) : "",
      allowCustomMusic: plan.allowCustomMusic,
      isActive: plan.isActive,
    };
  }
  return map;
}

function sortPlans(list: AdminPlanDto[]): AdminPlanDto[] {
  return [...list].sort(
    (a, b) =>
      a.priceIdr - b.priceIdr ||
      a.durationMonths - b.durationMonths ||
      a.id.localeCompare(b.id),
  );
}

export default function AdminPlansTab({
  plans,
  onPlansChange,
  onClearBanners,
  onError,
  onSuccess,
  onRequestConfirm,
}: AdminPlansTabProps) {
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanDraft>>(() =>
    buildPlanDraftMap(plans),
  );
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newPlan, setNewPlan] = useState<NewPlanFormState>(EMPTY_NEW_PLAN);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setPlanDrafts((prev) => {
      const next = { ...prev };
      for (const plan of plans) {
        if (!next[plan.id]) {
          next[plan.id] = {
            name: plan.name,
            priceIdr: String(plan.priceIdr),
            originalPriceIdr:
              plan.originalPriceIdr !== null
                ? String(plan.originalPriceIdr)
                : "",
            promoLabel: plan.promoLabel ?? "",
            durationMonths: String(plan.durationMonths),
            maxPhotos: String(plan.maxPhotos),
            creditCost: plan.creditCost !== null ? String(plan.creditCost) : "",
            allowCustomMusic: plan.allowCustomMusic,
            isActive: plan.isActive,
          };
        }
      }
      return next;
    });
  }, [plans]);

  async function refreshPlansFromServer(): Promise<AdminPlanDto[] | null> {
    try {
      const res = await fetch("/api/admin/plans");
      const body = (await res.json()) as {
        ok: boolean;
        data?: { plans: AdminPlanDto[] };
      };
      if (res.ok && body.ok && body.data) {
        onPlansChange(body.data.plans);
        setPlanDrafts(buildPlanDraftMap(body.data.plans));
        return body.data.plans;
      }
    } catch {
      // Fallback to local state update if refresh fails
    }
    return null;
  }

  async function handleCreatePlan(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    onClearBanners();

    const cleanId = newPlan.id.trim().toLowerCase();
    if (!/^[a-z0-9-]{3,40}$/.test(cleanId)) {
      onError(
        "ID paket wajib 3–40 karakter huruf kecil (a-z), angka (0-9), atau tanda hubung (-).",
      );
      return;
    }

    const cleanName = newPlan.name.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      onError("Nama paket wajib 2–80 karakter.");
      return;
    }

    const priceIdr = Number(newPlan.priceIdr);
    if (!Number.isInteger(priceIdr) || priceIdr < 10_000) {
      onError("Harga paket minimal Rp 10.000 (bilangan bulat IDR).");
      return;
    }

    const originalPriceRaw = newPlan.originalPriceIdr.trim();
    const originalPriceIdr = originalPriceRaw ? Number(originalPriceRaw) : null;
    if (
      originalPriceIdr !== null &&
      (!Number.isInteger(originalPriceIdr) || originalPriceIdr <= priceIdr)
    ) {
      onError("Harga coret harus lebih besar dari harga aktif paket.");
      return;
    }

    const promoLabel = newPlan.promoLabel.trim() || null;
    if (promoLabel && promoLabel.length > 40) {
      onError("Label promo maksimal 40 karakter.");
      return;
    }

    const durationMonths = Number(newPlan.durationMonths);
    if (
      !Number.isInteger(durationMonths) ||
      durationMonths < 1 ||
      durationMonths > 60
    ) {
      onError("Durasi paket wajib 1–60 bulan.");
      return;
    }

    const maxPhotos = Number(newPlan.maxPhotos);
    if (!Number.isInteger(maxPhotos) || maxPhotos < 1 || maxPhotos > 25) {
      onError("Maksimal foto galeri wajib 1–25.");
      return;
    }

    const creditCostRaw = newPlan.creditCost.trim();
    const creditCost = creditCostRaw ? Number(creditCostRaw) : null;
    if (
      creditCost !== null &&
      (!Number.isInteger(creditCost) || creditCost < 1 || creditCost > 1000)
    ) {
      onError("Biaya kredit harus berupa bilangan bulat 1–1.000 (atau kosongkan).");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/admin/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: cleanId,
          name: cleanName,
          priceIdr,
          originalPriceIdr,
          promoLabel,
          durationMonths,
          maxPhotos,
          creditCost,
          allowCustomMusic: newPlan.allowCustomMusic,
          isActive: newPlan.isActive,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { plan: AdminPlanDto };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        onError(body.error?.message ?? "Gagal menambahkan paket baru.");
        return;
      }

      const createdPlan = body.data.plan;
      const refreshed = await refreshPlansFromServer();
      if (!refreshed) {
        const nextList = sortPlans([...plans, createdPlan]);
        onPlansChange(nextList);
        setPlanDrafts(buildPlanDraftMap(nextList));
      }
      setNewPlan(EMPTY_NEW_PLAN);
      setShowCreateForm(false);
      onSuccess(`Paket baru "${createdPlan.name}" berhasil ditambahkan.`);
    } catch {
      onError("Gangguan jaringan saat menambahkan paket baru.");
    } finally {
      setCreating(false);
    }
  }

  function requestPlanSaveConfirmation(plan: AdminPlanDto) {
    onClearBanners();
    const draft = planDrafts[plan.id];
    if (!draft) return;

    const priceIdr = Number(draft.priceIdr);
    const originalPriceRaw = draft.originalPriceIdr.trim();
    const originalPriceIdr = originalPriceRaw ? Number(originalPriceRaw) : null;
    const promoLabel = draft.promoLabel.trim() || null;
    const durationMonths = Number(draft.durationMonths);
    const maxPhotos = Number(draft.maxPhotos);
    const creditCostRaw = draft.creditCost.trim();
    const creditCost = creditCostRaw ? Number(creditCostRaw) : null;

    if (draft.name.trim().length < 2 || draft.name.trim().length > 80) {
      onError("Nama paket wajib 2–80 karakter.");
      return;
    }
    if (!Number.isInteger(priceIdr) || priceIdr < 10_000) {
      onError("Harga paket harus berupa bilangan bulat minimal Rp 10.000.");
      return;
    }
    if (
      originalPriceIdr !== null &&
      (!Number.isInteger(originalPriceIdr) || originalPriceIdr <= priceIdr)
    ) {
      onError(
        "Harga coret harus berupa bilangan bulat yang lebih besar dari harga aktif.",
      );
      return;
    }
    if (promoLabel && promoLabel.length > 40) {
      onError("Label promo maksimal 40 karakter.");
      return;
    }
    if (
      !Number.isInteger(durationMonths) ||
      durationMonths < 1 ||
      durationMonths > 60
    ) {
      onError("Durasi paket wajib 1–60 bulan.");
      return;
    }
    if (!Number.isInteger(maxPhotos) || maxPhotos < 1 || maxPhotos > 25) {
      onError("Kuota foto galeri wajib 1–25.");
      return;
    }
    if (
      creditCost !== null &&
      (!Number.isInteger(creditCost) || creditCost < 1 || creditCost > 1000)
    ) {
      onError("Biaya kredit wajib bilangan bulat 1–1.000 (atau kosongkan).");
      return;
    }

    onRequestConfirm({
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
          label: "Harga Coret & Label Promo",
          value: `${originalPriceIdr ? formatRupiah(originalPriceIdr) : "Tidak ada"} · ${promoLabel ?? "Tanpa badge"}`,
        },
        {
          label: "Durasi & Kuota Foto",
          value: `${durationMonths} bulan · Maks ${maxPhotos} foto`,
        },
        {
          label: "Biaya Kredit Mitra",
          value: creditCost !== null ? `${creditCost} Kredit` : "Tidak bisa tukar kredit",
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
              originalPriceIdr,
              promoLabel,
              durationMonths,
              maxPhotos,
              creditCost,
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
        const refreshed = await refreshPlansFromServer();
        if (!refreshed) {
          const nextList = sortPlans(
            plans.map((item) =>
              item.id === updatedPlan.id ? updatedPlan : item,
            ),
          );
          onPlansChange(nextList);
          setPlanDrafts(buildPlanDraftMap(nextList));
        }
        onSuccess(`Paket "${updatedPlan.name}" berhasil diperbarui.`);
      },
    });
  }

  function requestPlanDeleteConfirmation(plan: AdminPlanDto) {
    onClearBanners();
    onRequestConfirm({
      title: `Hapus Paket ${plan.name}?`,
      subtitle:
        "Paket hanya dapat dihapus jika belum pernah dipakai oleh undangan atau transaksi apa pun.",
      details: [
        { label: "ID Paket", value: plan.id },
        { label: "Harga", value: formatRupiah(plan.priceIdr) },
        { label: "Penjualan Lunas", value: `${plan.paidOrderCount} transaksi` },
      ],
      warning:
        "Jika paket sudah memiliki riwayat transaksi atau undangan, sistem akan menolak penghapusan dan Anda cukup menonaktifkannya saja.",
      confirmLabel: "Ya, Hapus Paket",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/plans/${encodeURIComponent(plan.id)}`,
          { method: "DELETE" },
        );
        const body = (await res.json()) as {
          ok: boolean;
          error?: { message: string };
        };
        if (!res.ok || !body.ok) {
          throw new Error(
            body.error?.message ?? "Gagal menghapus paket langganan.",
          );
        }

        const refreshed = await refreshPlansFromServer();
        if (!refreshed) {
          const nextList = plans.filter((item) => item.id !== plan.id);
          onPlansChange(nextList);
          setPlanDrafts(buildPlanDraftMap(nextList));
        }
        onSuccess(`Paket "${plan.name}" berhasil dihapus.`);
      },
    });
  }

  return (
    <section className="space-y-6" aria-label="Kelola Harga dan Paket">
      <div className="flex flex-col gap-3 border border-[#B5935B]/40 bg-[#F3EDE2]/60 px-4 py-3 text-xs text-[#6B6257] sm:flex-row sm:items-center sm:justify-between">
        <p>
          <strong className="text-[#1A1816]">Catatan Integritas Billing:</strong>{" "}
          Mengubah harga atau menonaktifkan paket tidak memengaruhi nominal{" "}
          <code className="font-mono">amount_idr</code> pada order transaksi
          yang sudah dibuat sebelumnya. Badge{" "}
          <strong className="text-[#1A1816]">PALING POPULER</strong> otomatis
          mengikuti paket aktif dengan penjualan sukses terbanyak.
        </p>

        <button
          type="button"
          onClick={() => {
            onClearBanners();
            setShowCreateForm((prev) => !prev);
          }}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full bg-[#1A1816] px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27]"
        >
          {showCreateForm ? "Tutup Form" : "+ Tambah Paket Baru"}
        </button>
      </div>

      {/* Form Tambah Paket Baru */}
      {showCreateForm && (
        <form
          onSubmit={handleCreatePlan}
          className="border border-[#E6DDD0] bg-white p-6"
        >
          <div className="border-b border-[#E6DDD0] pb-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
              Paket Penjualan Baru
            </p>
            <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
              Tambah Paket Masa Aktif
            </h2>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="new-plan-id"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                ID Slug Paket
              </label>
              <input
                id="new-plan-id"
                type="text"
                required
                maxLength={40}
                value={newPlan.id}
                onChange={(e) =>
                  setNewPlan((prev) => ({
                    ...prev,
                    id: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
                  }))
                }
                placeholder="plan-3m"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 font-mono text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-plan-name"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Nama Paket
              </label>
              <input
                id="new-plan-name"
                type="text"
                required
                maxLength={80}
                value={newPlan.name}
                onChange={(e) =>
                  setNewPlan((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Paket Hemat 3 Bulan"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-plan-price"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Harga Aktif (IDR)
              </label>
              <input
                id="new-plan-price"
                type="number"
                required
                min={10000}
                step={1000}
                value={newPlan.priceIdr}
                onChange={(e) =>
                  setNewPlan((prev) => ({ ...prev, priceIdr: e.target.value }))
                }
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-plan-original-price"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Harga Coret (Opsional)
              </label>
              <input
                id="new-plan-original-price"
                type="number"
                min={10000}
                step={1000}
                value={newPlan.originalPriceIdr}
                onChange={(e) =>
                  setNewPlan((prev) => ({
                    ...prev,
                    originalPriceIdr: e.target.value,
                  }))
                }
                placeholder="Kosongkan jika non-promo"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="new-plan-promo-label"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Label Badge Promo (Opsional)
              </label>
              <input
                id="new-plan-promo-label"
                type="text"
                maxLength={40}
                value={newPlan.promoLabel}
                onChange={(e) =>
                  setNewPlan((prev) => ({ ...prev, promoLabel: e.target.value }))
                }
                placeholder="Contoh: PAKET BARU atau HEMAT 20%"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-plan-duration"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Durasi (1–60 Bulan)
              </label>
              <input
                id="new-plan-duration"
                type="number"
                required
                min={1}
                max={60}
                value={newPlan.durationMonths}
                onChange={(e) =>
                  setNewPlan((prev) => ({
                    ...prev,
                    durationMonths: e.target.value,
                  }))
                }
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-plan-max-photos"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Maksimal Foto (1–25)
              </label>
              <input
                id="new-plan-max-photos"
                type="number"
                required
                min={1}
                max={25}
                value={newPlan.maxPhotos}
                onChange={(e) =>
                  setNewPlan((prev) => ({ ...prev, maxPhotos: e.target.value }))
                }
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-plan-credit-cost"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Biaya Kredit (Opsional)
              </label>
              <input
                id="new-plan-credit-cost"
                type="number"
                min={1}
                max={1000}
                value={newPlan.creditCost}
                onChange={(e) =>
                  setNewPlan((prev) => ({ ...prev, creditCost: e.target.value }))
                }
                placeholder="Kosongkan jika non-kredit"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-col justify-end gap-2 sm:col-span-2 lg:col-span-4">
              <div className="flex flex-wrap gap-6">
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#1A1816]">
                  <input
                    type="checkbox"
                    checked={newPlan.allowCustomMusic}
                    onChange={(e) =>
                      setNewPlan((prev) => ({
                        ...prev,
                        allowCustomMusic: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-[#1A1816]"
                  />
                  Izinkan Musik Latar Kustom
                </label>

                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#1A1816]">
                  <input
                    type="checkbox"
                    checked={newPlan.isActive}
                    onChange={(e) =>
                      setNewPlan((prev) => ({
                        ...prev,
                        isActive: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-[#1A1816]"
                  />
                  Langsung Tampilkan di Katalog Publik
                </label>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-[#E6DDD0] pt-4">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="min-h-[44px] rounded-full border border-[#E6DDD0] bg-white px-5 text-xs font-medium text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
            >
              {creating ? "Menyimpan..." : "Simpan Paket Baru"}
            </button>
          </div>
        </form>
      )}

      {/* Daftar Paket */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {plans.map((plan) => {
          const draft = planDrafts[plan.id] ?? {
            name: plan.name,
            priceIdr: String(plan.priceIdr),
            originalPriceIdr:
              plan.originalPriceIdr !== null
                ? String(plan.originalPriceIdr)
                : "",
            promoLabel: plan.promoLabel ?? "",
            durationMonths: String(plan.durationMonths),
            maxPhotos: String(plan.maxPhotos),
            creditCost: plan.creditCost !== null ? String(plan.creditCost) : "",
            allowCustomMusic: plan.allowCustomMusic,
            isActive: plan.isActive,
          };
          const previewPrice = Number(draft.priceIdr) || 0;
          const previewOriginal = Number(draft.originalPriceIdr) || 0;
          const showStrikePreview =
            previewOriginal > previewPrice && previewPrice > 0;
          const previewPromoLabel = draft.promoLabel.trim();

          return (
            <article
              key={plan.id}
              className="border border-[#E6DDD0] bg-white p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E6DDD0] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-[#9E7B42]">
                      {plan.id}
                    </span>
                    <span className="rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-0.5 text-[10px] font-medium text-[#6B6257]">
                      {plan.paidOrderCount} transaksi lunas
                    </span>
                  </div>
                  <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
                    {plan.name}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {plan.isMostPopular && (
                    <span className="rounded-full border border-[#B5935B] bg-[#B5935B]/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9E7B42]">
                      PALING POPULER
                    </span>
                  )}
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
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Nama Paket
                  </label>
                  <input
                    type="text"
                    maxLength={80}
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
                    min={10000}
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
                    Harga Coret (Opsional)
                  </label>
                  <input
                    type="number"
                    min={10000}
                    step={1000}
                    value={draft.originalPriceIdr}
                    onChange={(e) =>
                      setPlanDrafts((prev) => ({
                        ...prev,
                        [plan.id]: {
                          ...draft,
                          originalPriceIdr: e.target.value,
                        },
                      }))
                    }
                    placeholder="Kosongkan jika non-promo"
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Label Badge Promo (Opsional, Maks. 40 Karakter)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={draft.promoLabel}
                    onChange={(e) =>
                      setPlanDrafts((prev) => ({
                        ...prev,
                        [plan.id]: { ...draft, promoLabel: e.target.value },
                      }))
                    }
                    placeholder="Contoh: PROMO LAUNCHING atau HEMAT 33%"
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="border border-[#E6DDD0] bg-[#FAF7F2] p-3.5 sm:col-span-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9E7B42]">
                    Preview Tampilan Publik
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      {showStrikePreview && (
                        <p className="text-xs text-[#9B9185]">
                          <s>{formatRupiah(previewOriginal)}</s>
                        </p>
                      )}
                      <p className="font-serif text-xl font-semibold text-[#1A1816]">
                        {formatRupiah(previewPrice)}{" "}
                        <span className="font-sans text-xs font-normal text-[#6B6257]">
                          / {draft.durationMonths || 0} bulan
                        </span>
                      </p>
                    </div>
                    {previewPromoLabel && (
                      <span className="rounded-full border border-[#B5935B] bg-[#B5935B]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9E7B42]">
                        {previewPromoLabel}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Durasi (1–60 Bulan)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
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
                    Maksimal Foto Galeri (1–25)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={25}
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

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Biaya Kredit Mitra (Opsional, Kosong = Tidak Bisa Tukar Kredit)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={draft.creditCost}
                    onChange={(e) =>
                      setPlanDrafts((prev) => ({
                        ...prev,
                        [plan.id]: { ...draft, creditCost: e.target.value },
                      }))
                    }
                    placeholder="Contoh: 1 atau 2 (kosongkan untuk nonaktifkan penukaran kredit)"
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex flex-col justify-end gap-2.5 pt-1 sm:col-span-2">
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

              <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-[#E6DDD0] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => requestPlanDeleteConfirmation(plan)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-rose-200 bg-rose-50 px-5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  Hapus Paket
                </button>

                <button
                  type="button"
                  onClick={() => requestPlanSaveConfirmation(plan)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27]"
                >
                  Simpan Perubahan Harga
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

import { useState, type SyntheticEvent } from "react";
import type { AdminCreditBundleDto } from "@/services/admin/admin.service";

interface ConfirmDialogRequest {
  title: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  warning?: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

interface AdminCreditBundlesTabProps {
  bundles: AdminCreditBundleDto[];
  onBundlesChange: (nextBundles: AdminCreditBundleDto[]) => void;
  onClearBanners: () => void;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogRequest) => void;
}

interface BundleDraft {
  name: string;
  description: string;
  credits: string;
  priceIdr: string;
  originalPriceIdr: string;
  promoLabel: string;
  isActive: boolean;
}

interface NewBundleForm {
  id: string;
  name: string;
  description: string;
  credits: string;
  priceIdr: string;
  originalPriceIdr: string;
  promoLabel: string;
  isActive: boolean;
}

const EMPTY_NEW_BUNDLE: NewBundleForm = {
  id: "",
  name: "",
  description: "",
  credits: "5",
  priceIdr: "275000",
  originalPriceIdr: "",
  promoLabel: "",
  isActive: true,
};

function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function buildDraftMap(
  list: AdminCreditBundleDto[],
): Record<string, BundleDraft> {
  const map: Record<string, BundleDraft> = {};
  for (const b of list) {
    map[b.id] = {
      name: b.name,
      description: b.description,
      credits: String(b.credits),
      priceIdr: String(b.priceIdr),
      originalPriceIdr:
        b.originalPriceIdr !== null ? String(b.originalPriceIdr) : "",
      promoLabel: b.promoLabel ?? "",
      isActive: b.isActive,
    };
  }
  return map;
}

export default function AdminCreditBundlesTab({
  bundles,
  onBundlesChange,
  onClearBanners,
  onError,
  onSuccess,
  onRequestConfirm,
}: AdminCreditBundlesTabProps) {
  const [drafts, setDrafts] = useState<Record<string, BundleDraft>>(() =>
    buildDraftMap(bundles),
  );
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newBundle, setNewBundle] = useState<NewBundleForm>(EMPTY_NEW_BUNDLE);
  const [creating, setCreating] = useState(false);

  async function refreshBundles(): Promise<AdminCreditBundleDto[] | null> {
    try {
      const res = await fetch("/api/admin/credit-bundles");
      const body = (await res.json()) as {
        ok: boolean;
        data?: { bundles: AdminCreditBundleDto[] };
      };
      if (res.ok && body.ok && body.data) {
        onBundlesChange(body.data.bundles);
        setDrafts(buildDraftMap(body.data.bundles));
        return body.data.bundles;
      }
    } catch {
      // Fallback to local state
    }
    return null;
  }

  async function handleCreateBundle(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    onClearBanners();

    const cleanId = newBundle.id.trim().toLowerCase();
    if (!/^[a-z0-9-]{3,40}$/.test(cleanId)) {
      onError(
        "ID bundle wajib 3–40 karakter huruf kecil (a-z), angka (0-9), atau tanda hubung (-).",
      );
      return;
    }

    const cleanName = newBundle.name.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      onError("Nama bundle wajib 2–80 karakter.");
      return;
    }

    const credits = Number(newBundle.credits);
    if (!Number.isInteger(credits) || credits < 1 || credits > 1000) {
      onError("Jumlah kredit wajib bilangan bulat 1–1.000.");
      return;
    }

    const priceIdr = Number(newBundle.priceIdr);
    if (!Number.isInteger(priceIdr) || priceIdr < 10_000) {
      onError("Harga bundle minimal Rp 10.000.");
      return;
    }

    const originalRaw = newBundle.originalPriceIdr.trim();
    const originalPriceIdr = originalRaw ? Number(originalRaw) : null;
    if (
      originalPriceIdr !== null &&
      (!Number.isInteger(originalPriceIdr) || originalPriceIdr <= priceIdr)
    ) {
      onError("Harga coret harus lebih besar dari harga aktif bundle.");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/admin/credit-bundles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: cleanId,
          name: cleanName,
          description: newBundle.description.trim(),
          credits,
          priceIdr,
          originalPriceIdr,
          promoLabel: newBundle.promoLabel.trim() || null,
          isActive: newBundle.isActive,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { bundle: AdminCreditBundleDto };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        onError(body.error?.message ?? "Gagal menambahkan bundle kredit.");
        return;
      }

      const created = body.data.bundle;
      const refreshed = await refreshBundles();
      if (!refreshed) {
        const next = [...bundles, created].sort(
          (a, b) => a.credits - b.credits || a.priceIdr - b.priceIdr,
        );
        onBundlesChange(next);
        setDrafts(buildDraftMap(next));
      }
      setNewBundle(EMPTY_NEW_BUNDLE);
      setShowCreateForm(false);
      onSuccess(`Bundle kredit "${created.name}" berhasil ditambahkan.`);
    } catch {
      onError("Gangguan jaringan saat membuat bundle kredit.");
    } finally {
      setCreating(false);
    }
  }

  function requestSaveConfirmation(bundle: AdminCreditBundleDto) {
    onClearBanners();
    const draft = drafts[bundle.id];
    if (!draft) return;

    const credits = Number(draft.credits);
    const priceIdr = Number(draft.priceIdr);
    const originalRaw = draft.originalPriceIdr.trim();
    const originalPriceIdr = originalRaw ? Number(originalRaw) : null;
    const promoLabel = draft.promoLabel.trim() || null;

    if (draft.name.trim().length < 2 || draft.name.trim().length > 80) {
      onError("Nama bundle wajib 2–80 karakter.");
      return;
    }
    if (!Number.isInteger(credits) || credits < 1 || credits > 1000) {
      onError("Jumlah kredit wajib bilangan bulat 1–1.000.");
      return;
    }
    if (!Number.isInteger(priceIdr) || priceIdr < 10_000) {
      onError("Harga bundle minimal Rp 10.000.");
      return;
    }
    if (
      originalPriceIdr !== null &&
      (!Number.isInteger(originalPriceIdr) || originalPriceIdr <= priceIdr)
    ) {
      onError("Harga coret harus lebih besar dari harga aktif bundle.");
      return;
    }

    onRequestConfirm({
      title: `Simpan Perubahan ${bundle.name}?`,
      subtitle:
        "Perubahan tarif dan jumlah kredit hanya berlaku untuk pembelian bundle baru.",
      details: [
        { label: "ID Bundle", value: bundle.id },
        { label: "Jumlah Kredit", value: `${credits} Kredit` },
        { label: "Harga Aktif", value: formatRupiah(priceIdr) },
        {
          label: "Status",
          value: draft.isActive ? "Aktif di Dashboard Mitra" : "Nonaktif",
        },
      ],
      confirmLabel: "Ya, Simpan Bundle",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/credit-bundles/${encodeURIComponent(bundle.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: draft.name.trim(),
              description: draft.description.trim(),
              credits,
              priceIdr,
              originalPriceIdr,
              promoLabel,
              isActive: draft.isActive,
            }),
          },
        );
        const body = (await res.json()) as {
          ok: boolean;
          data?: { bundle: AdminCreditBundleDto };
          error?: { message: string };
        };
        if (!res.ok || !body.ok || !body.data) {
          throw new Error(
            body.error?.message ?? "Gagal menyimpan bundle kredit.",
          );
        }

        const updated = body.data.bundle;
        const refreshed = await refreshBundles();
        if (!refreshed) {
          const next = bundles.map((item) =>
            item.id === updated.id ? updated : item,
          );
          onBundlesChange(next);
          setDrafts(buildDraftMap(next));
        }
        onSuccess(`Bundle kredit "${updated.name}" berhasil diperbarui.`);
      },
    });
  }

  function requestDeleteConfirmation(bundle: AdminCreditBundleDto) {
    onClearBanners();
    onRequestConfirm({
      title: `Hapus Bundle ${bundle.name}?`,
      subtitle:
        "Bundle hanya dapat dihapus jika belum pernah dibeli oleh mitra mana pun.",
      details: [
        { label: "ID Bundle", value: bundle.id },
        { label: "Kredit", value: `${bundle.credits} Kredit` },
        { label: "Harga", value: formatRupiah(bundle.priceIdr) },
        { label: "Pembelian Lunas", value: `${bundle.paidOrderCount} order` },
      ],
      warning:
        "Jika bundle sudah memiliki riwayat transaksi di credit_orders, sistem akan menolak penghapusan dan Anda cukup menonaktifkannya saja.",
      confirmLabel: "Ya, Hapus Bundle",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/credit-bundles/${encodeURIComponent(bundle.id)}`,
          { method: "DELETE" },
        );
        const body = (await res.json()) as {
          ok: boolean;
          error?: { message: string };
        };
        if (!res.ok || !body.ok) {
          throw new Error(
            body.error?.message ?? "Gagal menghapus bundle kredit.",
          );
        }

        const refreshed = await refreshBundles();
        if (!refreshed) {
          const next = bundles.filter((item) => item.id !== bundle.id);
          onBundlesChange(next);
          setDrafts(buildDraftMap(next));
        }
        onSuccess(`Bundle "${bundle.name}" berhasil dihapus.`);
      },
    });
  }

  return (
    <section className="space-y-6" aria-label="Kelola Bundling Kredit WO">
      <div className="flex flex-col gap-3 border border-[#B5935B]/40 bg-[#F3EDE2]/60 px-4 py-3 text-xs text-[#6B6257] sm:flex-row sm:items-center sm:justify-between">
        <p>
          <strong className="text-[#1A1816]">Bundling Kredit Mitra:</strong>{" "}
          Mitra WO &amp; studio foto dapat membeli paket kredit di bawah ini dan
          menukarkannya sesuai <code className="font-mono">creditCost</code>{" "}
          masing-masing paket undangan.
        </p>

        <button
          type="button"
          onClick={() => {
            onClearBanners();
            setShowCreateForm((prev) => !prev);
          }}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full bg-[#1A1816] px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27]"
        >
          {showCreateForm ? "Tutup Form" : "+ Tambah Bundle Baru"}
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreateBundle}
          className="border border-[#E6DDD0] bg-white p-6"
        >
          <div className="border-b border-[#E6DDD0] pb-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
              Paket Bundling Baru
            </p>
            <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
              Tambah Bundling Kredit Mitra
            </h2>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="new-bundle-id"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                ID Slug Bundle
              </label>
              <input
                id="new-bundle-id"
                type="text"
                required
                maxLength={40}
                value={newBundle.id}
                onChange={(e) =>
                  setNewBundle((prev) => ({
                    ...prev,
                    id: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
                  }))
                }
                placeholder="wo-20-credits"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 font-mono text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-bundle-name"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Nama Bundle
              </label>
              <input
                id="new-bundle-name"
                type="text"
                required
                maxLength={80}
                value={newBundle.name}
                onChange={(e) =>
                  setNewBundle((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Bundling Mitra 20 Kredit"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-bundle-credits"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Jumlah Kredit (1–1.000)
              </label>
              <input
                id="new-bundle-credits"
                type="number"
                required
                min={1}
                max={1000}
                value={newBundle.credits}
                onChange={(e) =>
                  setNewBundle((prev) => ({ ...prev, credits: e.target.value }))
                }
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-bundle-price"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Harga Bundle (IDR)
              </label>
              <input
                id="new-bundle-price"
                type="number"
                required
                min={10000}
                step={1000}
                value={newBundle.priceIdr}
                onChange={(e) =>
                  setNewBundle((prev) => ({ ...prev, priceIdr: e.target.value }))
                }
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-bundle-original-price"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Harga Coret (Opsional)
              </label>
              <input
                id="new-bundle-original-price"
                type="number"
                min={10000}
                step={1000}
                value={newBundle.originalPriceIdr}
                onChange={(e) =>
                  setNewBundle((prev) => ({
                    ...prev,
                    originalPriceIdr: e.target.value,
                  }))
                }
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-bundle-promo"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Label Promo (Opsional)
              </label>
              <input
                id="new-bundle-promo"
                type="text"
                maxLength={40}
                value={newBundle.promoLabel}
                onChange={(e) =>
                  setNewBundle((prev) => ({
                    ...prev,
                    promoLabel: e.target.value,
                  }))
                }
                placeholder="Hemat 50%"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="new-bundle-desc"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Deskripsi Singkat
              </label>
              <input
                id="new-bundle-desc"
                type="text"
                maxLength={200}
                value={newBundle.description}
                onChange={(e) =>
                  setNewBundle((prev) => ({
                    ...prev,
                    description: e.target.value,
                  }))
                }
                placeholder="Cocok untuk paket agensi & studio foto"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#1A1816]">
                <input
                  type="checkbox"
                  checked={newBundle.isActive}
                  onChange={(e) =>
                    setNewBundle((prev) => ({
                      ...prev,
                      isActive: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#1A1816]"
                />
                Langsung Aktifkan di Dashboard Mitra
              </label>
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
              {creating ? "Menyimpan..." : "Simpan Bundle Baru"}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {bundles.map((bundle) => {
          const draft = drafts[bundle.id] ?? {
            name: bundle.name,
            description: bundle.description,
            credits: String(bundle.credits),
            priceIdr: String(bundle.priceIdr),
            originalPriceIdr:
              bundle.originalPriceIdr !== null
                ? String(bundle.originalPriceIdr)
                : "",
            promoLabel: bundle.promoLabel ?? "",
            isActive: bundle.isActive,
          };

          const unitCredits = Math.max(Number(draft.credits) || 1, 1);
          const unitPrice = Math.round((Number(draft.priceIdr) || 0) / unitCredits);

          return (
            <article
              key={bundle.id}
              className="border border-[#E6DDD0] bg-white p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E6DDD0] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-[#9E7B42]">
                      {bundle.id}
                    </span>
                    <span className="rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-0.5 text-[10px] font-medium text-[#6B6257]">
                      {bundle.paidOrderCount} transaksi lunas
                    </span>
                  </div>
                  <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
                    {bundle.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6B6257]">
                    ± {formatRupiah(unitPrice)} / kredit
                  </p>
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
                    Nama Bundle
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={draft.name}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [bundle.id]: { ...draft, name: e.target.value },
                      }))
                    }
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Jumlah Kredit
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={draft.credits}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [bundle.id]: { ...draft, credits: e.target.value },
                      }))
                    }
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Harga Aktif (IDR)
                  </label>
                  <input
                    type="number"
                    min={10000}
                    step={1000}
                    value={draft.priceIdr}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [bundle.id]: { ...draft, priceIdr: e.target.value },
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
                      setDrafts((prev) => ({
                        ...prev,
                        [bundle.id]: {
                          ...draft,
                          originalPriceIdr: e.target.value,
                        },
                      }))
                    }
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Label Promo (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={draft.promoLabel}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [bundle.id]: { ...draft, promoLabel: e.target.value },
                      }))
                    }
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                    Deskripsi
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={draft.description}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [bundle.id]: { ...draft, description: e.target.value },
                      }))
                    }
                    className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#1A1816]">
                    <input
                      type="checkbox"
                      checked={draft.isActive}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [bundle.id]: {
                            ...draft,
                            isActive: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 accent-[#1A1816]"
                    />
                    Tampilkan di Dashboard Mitra
                  </label>
                </div>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2.5 border-t border-[#E6DDD0] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => requestDeleteConfirmation(bundle)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-rose-200 bg-rose-50 px-5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  Hapus Bundle
                </button>
                <button
                  type="button"
                  onClick={() => requestSaveConfirmation(bundle)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27]"
                >
                  Simpan Perubahan
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

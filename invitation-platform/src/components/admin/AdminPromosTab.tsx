import { useState, type SyntheticEvent } from "react";
import type { AdminPromoDto } from "@/services/admin/admin.service";

interface ConfirmDialogRequest {
  title: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  warning?: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

interface AdminPromosTabProps {
  promos: AdminPromoDto[];
  onPromosChange: (updater: (prev: AdminPromoDto[]) => AdminPromoDto[]) => void;
  onClearBanners: () => void;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogRequest) => void;
}

interface PromoFormState {
  editingId: string | null;
  code: string;
  description: string;
  discountType: "percent" | "fixed";
  discountValue: string;
  maxDiscountIdr: string;
  minOrderIdr: string;
  maxUses: string;
  startsAtLocal: string;
  expiresAtLocal: string;
  isActive: boolean;
}

const EMPTY_PROMO_FORM: PromoFormState = {
  editingId: null,
  code: "",
  description: "",
  discountType: "percent",
  discountValue: "20",
  maxDiscountIdr: "",
  minOrderIdr: "0",
  maxUses: "",
  startsAtLocal: "",
  expiresAtLocal: "",
  isActive: true,
};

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

export default function AdminPromosTab({
  promos,
  onPromosChange,
  onClearBanners,
  onError,
  onSuccess,
  onRequestConfirm,
}: AdminPromosTabProps) {
  const [form, setForm] = useState<PromoFormState>(EMPTY_PROMO_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  function startEdit(promo: AdminPromoDto) {
    onClearBanners();
    setForm({
      editingId: promo.id,
      code: promo.code,
      description: promo.description,
      discountType: promo.discountType,
      discountValue: String(promo.discountValue),
      maxDiscountIdr:
        promo.maxDiscountIdr !== null ? String(promo.maxDiscountIdr) : "",
      minOrderIdr: String(promo.minOrderIdr),
      maxUses: promo.maxUses !== null ? String(promo.maxUses) : "",
      startsAtLocal: isoToDatetimeLocalValue(promo.startsAt),
      expiresAtLocal: isoToDatetimeLocalValue(promo.expiresAt),
      isActive: promo.isActive,
    });
  }

  function resetForm() {
    setForm(EMPTY_PROMO_FORM);
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    onClearBanners();

    const cleanCode = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(cleanCode)) {
      onError(
        "Kode voucher wajib 3–32 karakter (huruf A-Z, angka 0-9, '-' atau '_').",
      );
      return;
    }

    const discountValue = Number(form.discountValue);
    if (!Number.isInteger(discountValue)) {
      onError("Nilai diskon wajib berupa bilangan bulat.");
      return;
    }

    const maxDiscountIdr =
      form.discountType === "percent" && form.maxDiscountIdr.trim()
        ? Number(form.maxDiscountIdr)
        : null;
    if (
      maxDiscountIdr !== null &&
      (!Number.isInteger(maxDiscountIdr) || maxDiscountIdr < 1000)
    ) {
      onError("Maksimal potongan harus bilangan bulat minimal Rp 1.000.");
      return;
    }

    const minOrderIdr = form.minOrderIdr.trim() ? Number(form.minOrderIdr) : 0;
    if (!Number.isInteger(minOrderIdr) || minOrderIdr < 0) {
      onError("Minimal order tidak boleh negatif.");
      return;
    }

    const maxUses = form.maxUses.trim() ? Number(form.maxUses) : null;
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) {
      onError("Kuota maksimal pemakaian minimal 1.");
      return;
    }

    const startsAt = form.startsAtLocal.trim()
      ? new Date(form.startsAtLocal).toISOString()
      : null;
    const expiresAt = form.expiresAtLocal.trim()
      ? new Date(form.expiresAtLocal).toISOString()
      : null;

    const payload = {
      code: cleanCode,
      description: form.description.trim(),
      discountType: form.discountType,
      discountValue,
      maxDiscountIdr,
      minOrderIdr,
      maxUses,
      startsAt,
      expiresAt,
      isActive: form.isActive,
    };

    setSubmitting(true);
    try {
      const isEditing = Boolean(form.editingId);
      const url = isEditing
        ? `/api/admin/promos/${encodeURIComponent(form.editingId!)}`
        : "/api/admin/promos";
      const res = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { promo: AdminPromoDto };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        onError(body.error?.message ?? "Gagal menyimpan kode voucher.");
        return;
      }

      const saved = body.data.promo;
      onPromosChange((prev) =>
        isEditing
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev],
      );
      resetForm();
      onSuccess(
        isEditing
          ? `Voucher "${saved.code}" berhasil diperbarui.`
          : `Voucher baru "${saved.code}" berhasil dibuat.`,
      );
    } catch {
      onError("Gangguan jaringan saat menyimpan kode voucher.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(promo: AdminPromoDto) {
    onClearBanners();
    setBusyId(promo.id);
    try {
      const res = await fetch(
        `/api/admin/promos/${encodeURIComponent(promo.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !promo.isActive }),
        },
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { promo: AdminPromoDto };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        onError(body.error?.message ?? "Gagal mengubah status voucher.");
        return;
      }
      const updated = body.data.promo;
      onPromosChange((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      onSuccess(
        `Voucher "${updated.code}" ${updated.isActive ? "diaktifkan" : "dinonaktifkan"}.`,
      );
    } catch {
      onError("Gangguan jaringan saat mengubah status voucher.");
    } finally {
      setBusyId(null);
    }
  }

  function requestDelete(promo: AdminPromoDto) {
    onClearBanners();
    onRequestConfirm({
      title: `Hapus Voucher ${promo.code}?`,
      subtitle:
        "Kode voucher yang dihapus tidak dapat dipakai lagi untuk checkout baru.",
      details: [
        { label: "Kode Voucher", value: promo.code },
        {
          label: "Diskon",
          value:
            promo.discountType === "percent"
              ? `${promo.discountValue}%`
              : formatRupiah(promo.discountValue),
        },
        {
          label: "Terpakai",
          value: `${promo.usedCount} / ${promo.maxUses ?? "∞"}`,
        },
      ],
      warning:
        "Transaksi lama yang sudah menggunakan voucher ini tetap menyimpan riwayat kode dan nominal potongan secara utuh.",
      confirmLabel: "Ya, Hapus Voucher",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/promos/${encodeURIComponent(promo.id)}`,
          { method: "DELETE" },
        );
        const body = (await res.json()) as {
          ok: boolean;
          error?: { message: string };
        };
        if (!res.ok || !body.ok) {
          throw new Error(body.error?.message ?? "Gagal menghapus voucher.");
        }
        onPromosChange((prev) => prev.filter((item) => item.id !== promo.id));
        if (form.editingId === promo.id) {
          resetForm();
        }
        onSuccess(`Voucher "${promo.code}" berhasil dihapus.`);
      },
    });
  }

  return (
    <section className="space-y-8" aria-label="Kelola Kode Voucher">
      {/* Form Buat / Edit Voucher */}
      <form
        onSubmit={handleSubmit}
        className="border border-[#E6DDD0] bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DDD0] pb-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
              {form.editingId ? "Edit Voucher" : "Voucher Baru"}
            </p>
            <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
              {form.editingId
                ? `Perbarui Kode ${form.code}`
                : "Buat Kode Voucher Diskon"}
            </h2>
          </div>
          {form.editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[40px] rounded-full border border-[#E6DDD0] bg-white px-4 text-xs font-medium text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
            >
              Batal Edit
            </button>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="promo-code-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Kode Voucher
            </label>
            <input
              id="promo-code-input"
              type="text"
              required
              maxLength={32}
              value={form.code}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  code: e.target.value.toUpperCase(),
                }))
              }
              placeholder="LAUNCH30"
              className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 font-mono text-sm uppercase text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="promo-type-select"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Tipe Diskon
            </label>
            <select
              id="promo-type-select"
              value={form.discountType}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  discountType: e.target.value as "percent" | "fixed",
                }))
              }
              className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
            >
              <option value="percent">Persentase (%)</option>
              <option value="fixed">Potongan Tetap (Rp)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="promo-value-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              {form.discountType === "percent"
                ? "Nilai Diskon (1–90%)"
                : "Nilai Potongan (IDR)"}
            </label>
            <input
              id="promo-value-input"
              type="number"
              required
              min={form.discountType === "percent" ? 1 : 1000}
              max={form.discountType === "percent" ? 90 : 100_000_000}
              value={form.discountValue}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, discountValue: e.target.value }))
              }
              className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          {form.discountType === "percent" ? (
            <div>
              <label
                htmlFor="promo-max-discount-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Maks. Potongan (Opsional)
              </label>
              <input
                id="promo-max-discount-input"
                type="number"
                min={1000}
                step={1000}
                value={form.maxDiscountIdr}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    maxDiscountIdr: e.target.value,
                  }))
                }
                placeholder="Kosong = tanpa batas"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>
          ) : (
            <div className="flex items-end pb-2.5 text-xs text-[#6B6257]">
              Potongan langsung (minimal tagihan akhir Rp 10.000).
            </div>
          )}

          <div>
            <label
              htmlFor="promo-min-order-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Minimal Harga Paket (IDR)
            </label>
            <input
              id="promo-min-order-input"
              type="number"
              min={0}
              step={1000}
              value={form.minOrderIdr}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, minOrderIdr: e.target.value }))
              }
              className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="promo-max-uses-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Kuota Pemakaian (Opsional)
            </label>
            <input
              id="promo-max-uses-input"
              type="number"
              min={1}
              value={form.maxUses}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, maxUses: e.target.value }))
              }
              placeholder="Kosong = tanpa batas"
              className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="promo-starts-at-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Mulai Berlaku (Opsional)
            </label>
            <input
              id="promo-starts-at-input"
              type="datetime-local"
              value={form.startsAtLocal}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, startsAtLocal: e.target.value }))
              }
              className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="promo-expires-at-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Berakhir Pada (Opsional)
            </label>
            <input
              id="promo-expires-at-input"
              type="datetime-local"
              value={form.expiresAtLocal}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  expiresAtLocal: e.target.value,
                }))
              }
              className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label
              htmlFor="promo-desc-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Deskripsi / Catatan Voucher
            </label>
            <input
              id="promo-desc-input"
              type="text"
              maxLength={160}
              value={form.description}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Contoh: Diskon spesial peluncuran Dear Cupid"
              className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-end pb-2">
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#1A1816]">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, isActive: e.target.checked }))
                }
                className="h-4 w-4 accent-[#1A1816]"
              />
              Voucher Langsung Aktif
            </label>
          </div>
        </div>

        <div className="mt-6 flex justify-end border-t border-[#E6DDD0] pt-4">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50 sm:w-auto"
          >
            {submitting
              ? "Menyimpan..."
              : form.editingId
                ? "Simpan Perubahan Voucher"
                : "Buat Kode Voucher"}
          </button>
        </div>
      </form>

      {/* Daftar Voucher */}
      {promos.length === 0 ? (
        <div className="border border-[#E6DDD0] bg-white p-10 text-center text-sm text-[#6B6257]">
          Belum ada kode voucher. Buat voucher pertama Anda di formulir di atas.
        </div>
      ) : (
        <div className="overflow-x-auto border border-[#E6DDD0] bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6DDD0] bg-[#FAF7F2] text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]">
                <th className="px-4 py-3.5">Kode &amp; Deskripsi</th>
                <th className="px-4 py-3.5">Diskon</th>
                <th className="px-4 py-3.5">Kuota</th>
                <th className="px-4 py-3.5">Masa Berlaku</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD0]">
              {promos.map((promo) => {
                const isBusy = busyId === promo.id;
                return (
                  <tr key={promo.id} className="hover:bg-[#FAF7F2]/60">
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-mono text-xs font-bold text-[#1A1816]">
                        {promo.code}
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B6257]">
                        {promo.description || "Tanpa deskripsi"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-[#1A1816]">
                      <p className="font-semibold">
                        {promo.discountType === "percent"
                          ? `${promo.discountValue}%`
                          : formatRupiah(promo.discountValue)}
                      </p>
                      {promo.discountType === "percent" &&
                        promo.maxDiscountIdr !== null && (
                          <p className="mt-0.5 text-[11px] text-[#6B6257]">
                            Maks. {formatRupiah(promo.maxDiscountIdr)}
                          </p>
                        )}
                      {promo.minOrderIdr > 0 && (
                        <p className="mt-0.5 text-[11px] text-[#6B6257]">
                          Min. order {formatRupiah(promo.minOrderIdr)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top font-mono text-xs text-[#1A1816]">
                      {promo.usedCount} / {promo.maxUses ?? "∞"}
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-[#6B6257]">
                      <p>Mulai: {formatDateTime(promo.startsAt)}</p>
                      <p className="mt-0.5">
                        Akhir: {formatDateTime(promo.expiresAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                          promo.isActive
                            ? "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B]"
                            : "border-[#E6DDD0] bg-[#F3EDE2] text-[#6B6257]"
                        }`}
                      >
                        {promo.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 align-top text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => startEdit(promo)}
                          className="rounded-full border border-[#E6DDD0] bg-white px-3 py-1.5 text-xs font-medium text-[#1A1816] hover:border-[#B5935B]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive(promo)}
                          className="rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1A1816] hover:border-[#B5935B] disabled:opacity-50"
                        >
                          {promo.isActive ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => requestDelete(promo)}
                          className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

import { useState, type SyntheticEvent } from "react";
import { isValidHttpsUrl } from "@/core/schemas/partner";
import type { AdminUserDto } from "@/services/admin/admin.service";

interface ConfirmDialogRequest {
  title: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  warning?: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

interface AdminPartnersTabProps {
  users: AdminUserDto[];
  onUsersChange: (updater: (prev: AdminUserDto[]) => AdminUserDto[]) => void;
  onClearBanners: () => void;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogRequest) => void;
}

interface PartnerDraft {
  user: AdminUserDto;
  partnerName: string;
  partnerUrl: string;
  canSelfCobrand: boolean;
}

interface CreditAdjustDraft {
  user: AdminUserDto;
  delta: string;
  note: string;
}

export default function AdminPartnersTab({
  users,
  onUsersChange,
  onClearBanners,
  onError,
  onSuccess,
  onRequestConfirm,
}: AdminPartnersTabProps) {
  const [query, setQuery] = useState("");
  const [partnersOnly, setPartnersOnly] = useState(false);
  const [searching, setSearching] = useState(false);
  const [draft, setDraft] = useState<PartnerDraft | null>(null);
  const [creditDraft, setCreditDraft] = useState<CreditAdjustDraft | null>(
    null,
  );

  async function fetchUsers(nextQuery = query, nextPartnersOnly = partnersOnly) {
    onClearBanners();
    setSearching(true);
    try {
      const params = new URLSearchParams();
      if (nextQuery.trim()) params.set("q", nextQuery.trim());
      if (nextPartnersOnly) params.set("partnersOnly", "1");

      const res = await fetch(`/api/admin/users?${params.toString()}`);
      const body = (await res.json()) as {
        ok: boolean;
        data?: { users: AdminUserDto[] };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        onError(body.error?.message ?? "Gagal memuat daftar pengguna.");
        return;
      }
      const nextUsers = body.data.users;
      onUsersChange(() => nextUsers);
    } catch {
      onError("Gangguan jaringan saat mencari akun mitra.");
    } finally {
      setSearching(false);
    }
  }

  function handleSearchSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    void fetchUsers(query, partnersOnly);
  }

  function openPartnerEditor(targetUser: AdminUserDto) {
    onClearBanners();
    setCreditDraft(null);
    setDraft({
      user: targetUser,
      partnerName: targetUser.partnerName ?? "",
      partnerUrl: targetUser.partnerUrl ?? "",
      canSelfCobrand: targetUser.canSelfCobrand,
    });
  }

  function requestToggleSelfCobrand(targetUser: AdminUserDto) {
    onClearBanners();
    const nextEnabled = !targetUser.canSelfCobrand;
    onRequestConfirm({
      title: `${nextEnabled ? "Buka" : "Cabut"} Akses Self-Service Co-Branding ${targetUser.name}?`,
      subtitle: nextEnabled
        ? `Akun ${targetUser.email} akan diizinkan mengatur sendiri Nama Brand & Link Co-Branding dari Dashboard.`
        : `Akun ${targetUser.email} tidak lagi dapat mengubah Co-Branding secara mandiri dari Dashboard.`,
      details: [
        { label: "Akun Target", value: `${targetUser.name} (${targetUser.email})` },
        {
          label: "Status Self-Service Baru",
          value: nextEnabled ? "Aktif (Diizinkan)" : "Terkunci (Dicabut)",
        },
      ],
      confirmLabel: nextEnabled ? "Ya, Aktifkan Izin" : "Ya, Cabut Izin",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/users/${encodeURIComponent(targetUser.id)}/partner`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              canSelfCobrand: nextEnabled,
            }),
          },
        );
        const body = (await res.json()) as {
          ok: boolean;
          data?: { user: AdminUserDto };
          error?: { message: string };
        };
        if (!res.ok || !body.ok || !body.data) {
          throw new Error(
            body.error?.message ?? "Gagal mengubah izin self-service co-branding.",
          );
        }

        const updatedUser = body.data.user;
        onUsersChange((prev) =>
          prev.map((item) => (item.id === updatedUser.id ? updatedUser : item)),
        );
        if (draft?.user.id === updatedUser.id) {
          setDraft((prev) =>
            prev ? { ...prev, canSelfCobrand: updatedUser.canSelfCobrand } : null,
          );
        }
        onSuccess(
          `Izin Self-Service Co-Branding untuk ${updatedUser.email} kini ${
            updatedUser.canSelfCobrand ? "Aktif" : "Terkunci"
          }.`,
        );
      },
    });
  }

  function openCreditEditor(targetUser: AdminUserDto) {
    onClearBanners();
    setDraft(null);
    setCreditDraft({
      user: targetUser,
      delta: "1",
      note: "",
    });
  }

  function requestCreditAdjustment(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!creditDraft) return;
    onClearBanners();

    const delta = Number(creditDraft.delta);
    const note = creditDraft.note.trim();

    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 10_000) {
      onError("Perubahan kredit wajib bilangan bulat selain 0 (maks ±10.000).");
      return;
    }
    if (note.length < 3 || note.length > 200) {
      onError("Catatan penyesuaian kredit wajib 3–200 karakter.");
      return;
    }
    const nextBalance = creditDraft.user.creditBalance + delta;
    if (nextBalance < 0) {
      onError(
        `Saldo kredit tidak boleh negatif (saldo saat ini: ${creditDraft.user.creditBalance}).`,
      );
      return;
    }

    const targetUser = creditDraft.user;
    onRequestConfirm({
      title: `Sesuaikan Kredit ${targetUser.name}?`,
      subtitle: `Saldo kredit akun ${targetUser.email} akan diperbarui dan dicatat permanen di buku kas kredit.`,
      details: [
        { label: "Akun Target", value: `${targetUser.name} (${targetUser.email})` },
        { label: "Saldo Saat Ini", value: `${targetUser.creditBalance} Kredit` },
        {
          label: "Perubahan (Delta)",
          value: `${delta > 0 ? `+${delta}` : String(delta)} Kredit`,
        },
        { label: "Saldo Setelahnya", value: `${nextBalance} Kredit` },
        { label: "Catatan", value: note },
      ],
      confirmLabel: "Ya, Sesuaikan Kredit",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/users/${encodeURIComponent(targetUser.id)}/credits`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ delta, note }),
          },
        );
        const body = (await res.json()) as {
          ok: boolean;
          data?: { user: AdminUserDto };
          error?: { message: string };
        };
        if (!res.ok || !body.ok || !body.data) {
          throw new Error(
            body.error?.message ?? "Gagal menyesuaikan saldo kredit.",
          );
        }

        const updatedUser = body.data.user;
        onUsersChange((prev) =>
          prev.map((item) => (item.id === updatedUser.id ? updatedUser : item)),
        );
        setCreditDraft(null);
        onSuccess(
          `Saldo kredit ${updatedUser.email} diperbarui menjadi ${updatedUser.creditBalance} Kredit.`,
        );
      },
    });
  }

  function requestSavePartner(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft) return;
    onClearBanners();

    const cleanName = draft.partnerName.trim();
    const cleanUrl = draft.partnerUrl.trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      onError("Nama brand mitra wajib 2–80 karakter.");
      return;
    }

    if (cleanUrl.length > 0) {
      if (cleanUrl.length > 200 || !isValidHttpsUrl(cleanUrl)) {
        onError("Link mitra wajib URL https:// yang valid (maks. 200 karakter).");
        return;
      }
    }

    const targetUser = draft.user;

    onRequestConfirm({
      title: `Simpan Mitra Co-Branding untuk ${targetUser.name}?`,
      subtitle: `Seluruh undangan milik ${targetUser.email} (${targetUser.invitationCount} undangan) akan otomatis menampilkan footer Co-Branding.`,
      details: [
        { label: "Akun Target", value: `${targetUser.name} (${targetUser.email})` },
        { label: "Nama Brand Mitra", value: cleanName },
        { label: "Link Mitra", value: cleanUrl || "Tidak diisi" },
        {
          label: "Self-Service Co-Branding",
          value: draft.canSelfCobrand ? "Aktif" : "Terkunci",
        },
      ],
      warning:
        "Branding platform Dear Cupid dan CTA menuju Dear Cupid tetap dipertahankan di bawah nama mitra.",
      confirmLabel: "Ya, Simpan Co-Branding",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/users/${encodeURIComponent(targetUser.id)}/partner`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              partnerName: cleanName,
              partnerUrl: cleanUrl || null,
              canSelfCobrand: draft.canSelfCobrand,
            }),
          },
        );
        const body = (await res.json()) as {
          ok: boolean;
          data?: { user: AdminUserDto };
          error?: { message: string };
        };
        if (!res.ok || !body.ok || !body.data) {
          throw new Error(
            body.error?.message ?? "Gagal menyimpan pengaturan co-branding.",
          );
        }
        const updatedUser = body.data.user;
        onUsersChange((prev) =>
          prev.map((item) => (item.id === updatedUser.id ? updatedUser : item)),
        );
        setDraft(null);
        onSuccess(
          `Co-Branding "${updatedUser.partnerName}" berhasil diaktifkan untuk ${updatedUser.email}.`,
        );
      },
    });
  }

  function requestDisablePartner(targetUser: AdminUserDto) {
    onClearBanners();
    onRequestConfirm({
      title: `Nonaktifkan Co-Branding ${targetUser.partnerName ?? targetUser.name}?`,
      subtitle: `Semua undangan milik ${targetUser.email} akan kembali menampilkan footer standar Dear Cupid.`,
      details: [
        { label: "Akun Target", value: `${targetUser.name} (${targetUser.email})` },
        {
          label: "Mitra Sebelumnya",
          value: targetUser.partnerName ?? "—",
        },
      ],
      confirmLabel: "Ya, Nonaktifkan Co-Branding",
      onConfirm: async () => {
        const res = await fetch(
          `/api/admin/users/${encodeURIComponent(targetUser.id)}/partner`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              partnerName: null,
              partnerUrl: null,
            }),
          },
        );
        const body = (await res.json()) as {
          ok: boolean;
          data?: { user: AdminUserDto };
          error?: { message: string };
        };
        if (!res.ok || !body.ok || !body.data) {
          throw new Error(
            body.error?.message ?? "Gagal menonaktifkan co-branding.",
          );
        }
        const updatedUser = body.data.user;
        onUsersChange((prev) => {
          const mapped = prev.map((item) =>
            item.id === updatedUser.id ? updatedUser : item,
          );
          return partnersOnly
            ? mapped.filter((item) => Boolean(item.partnerName))
            : mapped;
        });
        if (draft?.user.id === updatedUser.id) {
          setDraft(null);
        }
        onSuccess(
          `Co-Branding untuk ${updatedUser.email} berhasil dinonaktifkan.`,
        );
      },
    });
  }

  const previewPartnerName = draft?.partnerName.trim() || "Nama Brand Mitra";
  const previewPartnerUrl = draft?.partnerUrl.trim() || "";
  const previewUrlValid =
    previewPartnerUrl.length > 0 && isValidHttpsUrl(previewPartnerUrl);

  return (
    <section className="space-y-6" aria-label="Kelola Mitra Co-Branding">
      {/* Search & Filter */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-col gap-3 border border-[#E6DDD0] bg-white p-4 sm:flex-row sm:items-end sm:p-5"
      >
        <div className="flex-1">
          <label
            htmlFor="admin-partner-search"
            className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
          >
            Cari Email, Nama Pengguna, atau Nama Mitra
          </label>
          <input
            id="admin-partner-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Contoh: studio@mitra.com atau Studio Foto Rina"
            className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
          />
        </div>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 px-1 text-xs font-medium text-[#1A1816]">
          <input
            type="checkbox"
            checked={partnersOnly}
            onChange={(e) => {
              const checked = e.target.checked;
              setPartnersOnly(checked);
              void fetchUsers(query, checked);
            }}
            className="h-4 w-4 accent-[#1A1816]"
          />
          Hanya Mitra Aktif
        </label>

        <button
          type="submit"
          disabled={searching}
          className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27] disabled:opacity-50"
        >
          {searching ? "Mencari..." : "Cari Akun"}
        </button>
      </form>

      {/* Inline / Panel Editor Co-Branding */}
      {draft && (
        <form
          onSubmit={requestSavePartner}
          className="border border-[#B5935B] bg-white p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E6DDD0] pb-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                Pengaturan Mitra Co-Branding
              </p>
              <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
                {draft.user.name}{" "}
                <span className="text-base font-normal text-[#6B6257]">
                  ({draft.user.email})
                </span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="min-h-[36px] rounded-full border border-[#E6DDD0] px-3.5 text-xs font-medium text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
            >
              Tutup Editor
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="partner-name-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Nama Brand Mitra (2–80 Karakter)
              </label>
              <input
                id="partner-name-input"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={draft.partnerName}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev ? { ...prev, partnerName: e.target.value } : null,
                  )
                }
                placeholder="Contoh: Studio Foto Rina"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="partner-url-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Link Mitra (Opsional, https://)
              </label>
              <input
                id="partner-url-input"
                type="url"
                maxLength={200}
                value={draft.partnerUrl}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev ? { ...prev, partnerUrl: e.target.value } : null,
                  )
                }
                placeholder="https://instagram.com/studio.rina"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <label className="mt-4 flex min-h-[40px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#1A1816]">
            <input
              type="checkbox"
              checked={draft.canSelfCobrand}
              onChange={(e) =>
                setDraft((prev) =>
                  prev ? { ...prev, canSelfCobrand: e.target.checked } : null,
                )
              }
              className="h-4 w-4 accent-[#1A1816]"
            />
            Izinkan mitra mengubah sendiri pengaturan Co-Branding (Self-Service)
          </label>

          {/* Preview Singkat Footer Co-Branding */}
          <div className="mt-5 border border-[#E6DDD0] bg-[#FAF7F2] p-5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
              Preview Footer Undangan Mitra
            </p>
            <div className="mx-auto mt-3 max-w-md border border-[#E6DDD0] bg-white px-5 py-4">
              <p className="text-xs italic text-[#6B6257]">
                Dipersembahkan oleh
              </p>
              <p className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
                {previewUrlValid ? (
                  <span className="underline underline-offset-4">
                    {previewPartnerName}
                  </span>
                ) : (
                  previewPartnerName
                )}
              </p>
              <p className="mt-1.5 text-xs text-[#6B6257]">
                Powered by <strong className="text-[#1A1816]">Dear Cupid</strong>{" "}
                &middot; Digital Wedding Invitation &amp; Storyteller
              </p>
              <span className="mt-3 inline-block rounded-full border border-[#1A1816] px-4 py-1.5 text-[11px] font-medium text-[#1A1816]">
                Buat Undangan Digital Anda &rarr;
              </span>
            </div>
          </div>

          <div className="mt-5 flex flex-col-reverse gap-2.5 border-t border-[#E6DDD0] pt-4 sm:flex-row sm:items-center sm:justify-between">
            {draft.user.partnerName ? (
              <button
                type="button"
                onClick={() => requestDisablePartner(draft.user)}
                className="min-h-[44px] rounded-full border border-rose-200 bg-rose-50 px-5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                Nonaktifkan Co-Branding
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              className="min-h-[44px] rounded-full bg-[#1A1816] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[#FAF7F2] transition hover:bg-[#2F2B27]"
            >
              Simpan Co-Branding
            </button>
          </div>
        </form>
      )}

      {/* Inline / Panel Penyesuaian Kredit */}
      {creditDraft && (
        <form
          onSubmit={requestCreditAdjustment}
          className="border border-[#B5935B] bg-white p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E6DDD0] pb-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9E7B42]">
                Penyesuaian Kredit Mitra Manual
              </p>
              <h2 className="mt-1 font-serif text-2xl font-medium text-[#1A1816]">
                {creditDraft.user.name}{" "}
                <span className="text-base font-normal text-[#6B6257]">
                  (Saldo saat ini: {creditDraft.user.creditBalance} Kredit)
                </span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setCreditDraft(null)}
              className="min-h-[36px] rounded-full border border-[#E6DDD0] px-3.5 text-xs font-medium text-[#6B6257] hover:border-[#B5935B] hover:text-[#1A1816]"
            >
              Tutup
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="credit-adjust-delta"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Perubahan (+/- Kredit)
              </label>
              <input
                id="credit-adjust-delta"
                type="number"
                required
                value={creditDraft.delta}
                onChange={(e) =>
                  setCreditDraft((prev) =>
                    prev ? { ...prev, delta: e.target.value } : null,
                  )
                }
                placeholder="Contoh: 5 atau -1"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="credit-adjust-note"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Catatan Wajib (Audit Ledger)
              </label>
              <input
                id="credit-adjust-note"
                type="text"
                required
                minLength={3}
                maxLength={200}
                value={creditDraft.note}
                onChange={(e) =>
                  setCreditDraft((prev) =>
                    prev ? { ...prev, note: e.target.value } : null,
                  )
                }
                placeholder="Contoh: Bonus kredit kemitraan batch Desember"
                className="mt-1.5 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1816] focus:border-[#1A1816] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2 border-t border-[#E6DDD0] pt-4">
            <button
              type="button"
              onClick={() => setCreditDraft(null)}
              className="min-h-[44px] rounded-full border border-[#E6DDD0] bg-white px-5 text-xs font-medium text-[#6B6257] hover:border-[#B5935B]"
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
      )}

      {/* Daftar Akun Pengguna */}
      {users.length === 0 ? (
        <div className="border border-[#E6DDD0] bg-white p-10 text-center text-sm text-[#6B6257]">
          Tidak ada akun pengguna yang cocok dengan filter pencarian.
        </div>
      ) : (
        <div className="space-y-3">
          {users.map((usr) => (
            <article
              key={usr.id}
              className="flex flex-col justify-between gap-4 border border-[#E6DDD0] bg-white p-5 lg:flex-row lg:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-serif text-xl font-medium text-[#1A1816]">
                    {usr.name}
                  </span>
                  <span className="rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6257]">
                    {usr.role}
                  </span>
                  <span className="rounded-full border border-[#9AC4AA] bg-[#EEF5F0] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#24563B]">
                    {usr.creditBalance} Kredit
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                      usr.canSelfCobrand
                        ? "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B]"
                        : "border-[#E6DDD0] bg-[#FAF7F2] text-[#6B6257]"
                    }`}
                  >
                    Self-Service Co-Branding:{" "}
                    {usr.canSelfCobrand ? "Aktif" : "Terkunci"}
                  </span>
                  {usr.partnerName && (
                    <span className="rounded-full border border-[#B5935B] bg-[#B5935B]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9E7B42]">
                      Mitra Co-Branding
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#6B6257]">
                  <span>{usr.email}</span>
                  <span>{usr.invitationCount} undangan</span>
                  {usr.partnerName && (
                    <span>
                      Brand Mitra:{" "}
                      <strong className="text-[#1A1816]">
                        {usr.partnerName}
                      </strong>
                      {usr.partnerUrl && (
                        <>
                          {" "}
                          (
                          <a
                            href={usr.partnerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline hover:text-[#1A1816]"
                          >
                            {usr.partnerUrl}
                          </a>
                          )
                        </>
                      )}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {usr.partnerName && (
                  <button
                    type="button"
                    onClick={() => requestDisablePartner(usr)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                  >
                    Nonaktifkan Co-Branding
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => requestToggleSelfCobrand(usr)}
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-full border px-4 text-xs font-semibold transition ${
                    usr.canSelfCobrand
                      ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                      : "border-[#9AC4AA] bg-[#EEF5F0] text-[#24563B] hover:bg-[#e1efe6]"
                  }`}
                >
                  {usr.canSelfCobrand ? "Cabut Self-Service" : "Buka Self-Service"}
                </button>
                <button
                  type="button"
                  onClick={() => openCreditEditor(usr)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#B5935B] bg-[#FAF7F2] px-4 text-xs font-semibold text-[#9E7B42] transition hover:bg-[#F3EDE2]"
                >
                  Sesuaikan Kredit
                </button>
                <button
                  type="button"
                  onClick={() => openPartnerEditor(usr)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-5 text-xs font-semibold uppercase tracking-[0.1em] text-[#FAF7F2] transition hover:bg-[#2F2B27]"
                >
                  {usr.partnerName ? "Edit Mitra" : "Atur Co-Branding"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

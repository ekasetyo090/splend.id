import { useState, type SyntheticEvent } from "react";
import type { GuestDto } from "@/services/dashboard/guests.service";
import type {
  DashboardRsvpDto,
  RsvpSummary,
} from "@/services/rsvp/rsvp.service";
import StatusToast from "../ui/StatusToast";

interface GuestAndRsvpManagerProps {
  invitationId: string;
  slug: string;
  initialGuests: GuestDto[];
  initialRsvps: DashboardRsvpDto[];
  initialSummary: RsvpSummary;
}

const ATTENDANCE_BADGE: Record<
  DashboardRsvpDto["attendance"],
  { label: string; className: string }
> = {
  hadir: {
    label: "Hadir",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  ragu: {
    label: "Masih Ragu",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  tidak_hadir: {
    label: "Tidak Hadir",
    className: "bg-rose-100 text-rose-800 border-rose-200",
  },
};

export default function GuestAndRsvpManager({
  invitationId,
  slug,
  initialGuests,
  initialRsvps,
  initialSummary,
}: GuestAndRsvpManagerProps) {
  const [activeTab, setActiveTab] = useState<"guests" | "rsvps">("guests");
  const [guestsList, setGuestsList] = useState<GuestDto[]>(initialGuests);
  const [rsvpsList, setRsvpsList] = useState<DashboardRsvpDto[]>(initialRsvps);
  const [summary, setSummary] = useState<RsvpSummary>(initialSummary);

  // Add single guest state
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestGroup, setGuestGroup] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [showBulkForm, setShowBulkForm] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [copiedGuestId, setCopiedGuestId] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const filteredGuests = guestsList.filter((g) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      g.name.toLowerCase().includes(q) ||
      (g.groupLabel ?? "").toLowerCase().includes(q) ||
      (g.phone ?? "").includes(q)
    );
  });

  const sentCount = guestsList.filter((g) => g.isSent).length;

  async function handleAddSingleGuest(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusMessage(null);
    setLoadingAction(true);

    try {
      const res = await fetch(
        `/api/dashboard/invitations/${invitationId}/guests`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: guestName,
            phone: guestPhone || null,
            groupLabel: guestGroup || null,
          }),
        },
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { guests: GuestDto[] };
        error?: { message: string };
      };

      if (!res.ok || !body.ok || !body.data) {
        setStatusMessage({
          type: "error",
          text: body.error?.message ?? "Gagal menambahkan tamu.",
        });
        return;
      }

      setGuestsList((prev) => [...body.data!.guests, ...prev]);
      setGuestName("");
      setGuestPhone("");
      setGuestGroup("");
      setStatusMessage({
        type: "success",
        text: "Tamu berhasil ditambahkan.",
      });
    } catch {
      setStatusMessage({
        type: "error",
        text: "Gagal menghubungi server.",
      });
    } finally {
      setLoadingAction(false);
    }
  }

  async function handleBulkImport(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusMessage(null);

    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setStatusMessage({
        type: "error",
        text: "Masukkan minimal 1 baris nama tamu.",
      });
      return;
    }

    const parsedGuests = lines.map((line) => {
      const [rawName = "", rawPhone = "", rawGroup = ""] = line
        .split(",")
        .map((part) => part.trim());
      return {
        name: rawName,
        phone: rawPhone || null,
        groupLabel: rawGroup || null,
      };
    });

    setLoadingAction(true);
    try {
      const res = await fetch(
        `/api/dashboard/invitations/${invitationId}/guests`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guests: parsedGuests }),
        },
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { guests: GuestDto[] };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setStatusMessage({
          type: "error",
          text: body.error?.message ?? "Gagal mengimpor daftar tamu.",
        });
        return;
      }

      setGuestsList((prev) => [...body.data!.guests, ...prev]);
      setBulkText("");
      setShowBulkForm(false);
      setStatusMessage({
        type: "success",
        text: `${body.data.guests.length} tamu berhasil ditambahkan.`,
      });
    } catch {
      setStatusMessage({
        type: "error",
        text: "Terjadi gangguan jaringan saat impor massal.",
      });
    } finally {
      setLoadingAction(false);
    }
  }

  async function handleToggleGuestSent(guest: GuestDto, nextValue: boolean) {
    try {
      const res = await fetch(
        `/api/dashboard/invitations/${invitationId}/guests/${guest.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isSent: nextValue }),
        },
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { guest: GuestDto };
      };
      if (res.ok && body.ok && body.data) {
        setGuestsList((prev) =>
          prev.map((item) =>
            item.id === guest.id ? body.data!.guest : item,
          ),
        );
      }
    } catch {
      // Non-fatal UI sync failure
    }
  }

  async function handleDeleteGuest(guestId: string) {
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/dashboard/invitations/${invitationId}/guests/${guestId}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        setGuestsList((prev) => prev.filter((g) => g.id !== guestId));
        setStatusMessage({
          type: "success",
          text: "Tamu berhasil dihapus.",
        });
      } else {
        setStatusMessage({
          type: "error",
          text: "Gagal menghapus tamu.",
        });
      }
    } catch {
      setStatusMessage({
        type: "error",
        text: "Gagal menghapus tamu.",
      });
    }
  }

  async function handleCopyPersonalLink(guest: GuestDto) {
    try {
      await navigator.clipboard.writeText(guest.personalLink);
      setCopiedGuestId(guest.id);
      window.setTimeout(() => setCopiedGuestId(null), 2000);
    } catch {
      setStatusMessage({
        type: "error",
        text: "Browser menolak akses clipboard.",
      });
    }
  }

  async function handleToggleRsvpHidden(rsvp: DashboardRsvpDto) {
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/dashboard/invitations/${invitationId}/rsvps/${rsvp.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isHidden: !rsvp.isHidden }),
        },
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { rsvp: DashboardRsvpDto };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setStatusMessage({
          type: "error",
          text: body.error?.message ?? "Gagal mengubah status moderasi.",
        });
        return;
      }

      const updated = body.data.rsvp;
      setRsvpsList((prev) =>
        prev.map((item) => (item.id === rsvp.id ? updated : item)),
      );
      setSummary((prev) => ({
        ...prev,
        hiddenCount: prev.hiddenCount + (updated.isHidden ? 1 : -1),
      }));
      setStatusMessage({
        type: "success",
        text: updated.isHidden
          ? "Ucapan disembunyikan dari undangan publik."
          : "Ucapan ditampilkan kembali di undangan publik.",
      });
    } catch {
      setStatusMessage({
        type: "error",
        text: "Terjadi gangguan jaringan saat moderasi ucapan.",
      });
    }
  }

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={`/dashboard/invitations/${invitationId}/edit`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-4 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
            >
              &larr; Kembali ke Editor
            </a>
            <span className="font-mono text-xs text-[#6B6257]">
              /u/{slug}
            </span>
          </div>
          <h1 className="mt-3 font-serif text-2xl font-medium tracking-tight text-[#1A1816]">
            Manajemen Tamu &amp; <span className="italic text-[#9E7B42]">Buku Tamu (RSVP)</span>
          </h1>
        </div>

        <div className="flex w-full rounded-full border border-[#E6DDD0] bg-[#FAF7F2] p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab("guests")}
            className={`min-h-[44px] flex-1 rounded-full px-4 text-xs font-semibold transition sm:flex-none ${
              activeTab === "guests"
                ? "bg-[#1A1816] text-[#FAF7F2]"
                : "text-[#6B6257] hover:text-[#1A1816]"
            }`}
          >
            Daftar Tamu ({guestsList.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("rsvps")}
            className={`min-h-[44px] flex-1 rounded-full px-4 text-xs font-semibold transition sm:flex-none ${
              activeTab === "rsvps"
                ? "bg-[#1A1816] text-[#FAF7F2]"
                : "text-[#6B6257] hover:text-[#1A1816]"
            }`}
          >
            RSVP &amp; Ucapan ({summary.total})
          </button>
        </div>
      </div>

      <StatusToast
        variant={statusMessage?.type ?? "info"}
        message={statusMessage?.text ?? null}
        onClose={() => setStatusMessage(null)}
      />

      {/* TAB 1: GUESTS & WHATSAPP */}
      {activeTab === "guests" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E6DDD0] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6257]">Total Tamu</p>
              <p className="mt-1.5 font-serif text-3xl font-medium text-[#1A1816]">
                {guestsList.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6DDD0] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6257]">Sudah Dikirim</p>
              <p className="mt-1.5 font-serif text-3xl font-medium text-emerald-700">
                {sentCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6DDD0] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6257]">Belum Dikirim</p>
              <p className="mt-1.5 font-serif text-3xl font-medium text-[#9E7B42]">
                {guestsList.length - sentCount}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-medium text-[#1A1816]">
                {showBulkForm ? "Impor Daftar Tamu Massal" : "Tambah Tamu Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowBulkForm((prev) => !prev)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-4 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
              >
                {showBulkForm ? "Mode Input Satuan" : "Mode Impor Massal"}
              </button>
            </div>

            {showBulkForm ? (
              <form onSubmit={handleBulkImport} className="mt-4 space-y-3">
                <textarea
                  rows={5}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={
                    "Satu tamu per baris. Format: Nama, Nomor WA (opsional), Grup (opsional)\nBudi Santoso, 081234567890, Kantor\nSari & Keluarga, , Keluarga"
                  }
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] p-3 text-sm text-[#1A1816] focus:border-[#B5935B] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loadingAction}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-5 text-xs font-semibold text-[#FAF7F2] transition hover:bg-[#322E2A] disabled:opacity-50"
                >
                  {loadingAction ? "Mengimpor..." : "Simpan Semua Tamu"}
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleAddSingleGuest}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
              >
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Nama Tamu (cth: Budi & Keluarga)"
                  className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1A1816] focus:border-[#B5935B] focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={30}
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="No. WA opsional (0812...)"
                  className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1A1816] focus:border-[#B5935B] focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={50}
                  value={guestGroup}
                  onChange={(e) => setGuestGroup(e.target.value)}
                  placeholder="Grup opsional (Keluarga/Kantor)"
                  className="min-h-[44px] rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1A1816] focus:border-[#B5935B] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loadingAction}
                  className="min-h-[44px] rounded-full bg-[#1A1816] px-4 py-2.5 text-sm font-semibold text-[#FAF7F2] transition hover:bg-[#322E2A] disabled:opacity-50"
                >
                  + Tambah Tamu
                </button>
              </form>
            )}
          </section>

          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:p-6">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-serif text-xl font-medium text-[#1A1816]">
                Daftar Tamu Undangan
              </h2>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, nomor, atau grup..."
                className="min-h-[44px] w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2 text-sm text-[#1A1816] focus:border-[#B5935B] focus:outline-none sm:w-72"
              />
            </div>

            {filteredGuests.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#6B6257]">
                Belum ada tamu yang sesuai.
              </p>
            ) : (
              <div className="w-full overflow-x-auto">
                <table className="block w-full border-collapse text-left text-sm md:table">
                  <thead className="hidden md:table-header-group">
                    <tr className="border-b border-[#E6DDD0] text-[11px] uppercase tracking-[0.14em] text-[#6B6257]">
                      <th className="py-2.5 pr-4">Nama Tamu</th>
                      <th className="py-2.5 pr-4">Grup / WA</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="block space-y-3 md:table-row-group md:divide-y md:divide-[#E6DDD0]/60 md:space-y-0">
                    {filteredGuests.map((guest) => (
                      <tr
                        key={guest.id}
                        className="block rounded-xl border border-[#E6DDD0] bg-[#FAF7F2]/50 p-3.5 md:table-row md:rounded-none md:border-0 md:bg-transparent md:p-0"
                      >
                        <td className="block pb-2 md:table-cell md:py-3.5 md:pr-4">
                          <p className="font-semibold text-[#1A1816]">
                            {guest.name}
                          </p>
                          <p className="truncate font-mono text-[11px] text-[#6B6257] md:max-w-xs">
                            {guest.personalLink}
                          </p>
                        </td>
                        <td className="block pb-2 text-xs text-[#6B6257] md:table-cell md:py-3.5 md:pr-4">
                          {guest.groupLabel && (
                            <span className="mr-2 rounded-full border border-[#E6DDD0] bg-[#F3EDE2] px-2.5 py-0.5 font-medium text-[#1A1816]">
                              {guest.groupLabel}
                            </span>
                          )}
                          {guest.phone ?? "-"}
                        </td>
                        <td className="block pb-3 md:table-cell md:py-3.5 md:pr-4">
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleGuestSent(guest, !guest.isSent)
                            }
                            className={`inline-flex min-h-[36px] items-center rounded-full border px-3 text-xs font-semibold ${
                              guest.isSent
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-[#E6DDD0] bg-[#FAF7F2] text-[#6B6257]"
                            }`}
                          >
                            {guest.isSent ? "Terkirim" : "Belum"}
                          </button>
                        </td>
                        <td className="block md:table-cell md:py-3.5 md:text-right">
                          <div className="flex flex-wrap items-center gap-2 md:inline-flex">
                            <button
                              type="button"
                              onClick={() => void handleCopyPersonalLink(guest)}
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-[#E6DDD0] bg-white px-3.5 text-xs font-medium text-[#1A1816] hover:border-[#B5935B] md:min-h-[38px] md:flex-none"
                            >
                              {copiedGuestId === guest.id
                                ? "Tersalin!"
                                : "Salin Link"}
                            </button>
                            <a
                              href={guest.whatsappShareUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                if (!guest.isSent) {
                                  void handleToggleGuestSent(guest, true);
                                }
                              }}
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-emerald-700 px-3.5 text-xs font-semibold text-white hover:bg-emerald-800 md:min-h-[38px] md:flex-none"
                            >
                              Kirim WA
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleDeleteGuest(guest.id)}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-rose-200 px-3.5 text-xs text-rose-600 hover:bg-rose-50 md:min-h-[38px]"
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: RSVP & WISHES MODERATION */}
      {activeTab === "rsvps" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#E6DDD0] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6257]">Total RSVP</p>
              <p className="mt-1.5 font-serif text-3xl font-medium text-[#1A1816]">
                {summary.total}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6DDD0] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6257]">
                Hadir ({summary.totalGuestsAttending} orang)
              </p>
              <p className="mt-1.5 font-serif text-3xl font-medium text-emerald-700">
                {summary.hadir}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6DDD0] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6257]">Masih Ragu</p>
              <p className="mt-1.5 font-serif text-3xl font-medium text-[#9E7B42]">
                {summary.ragu}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6DDD0] bg-white p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6257]">Tidak Hadir</p>
              <p className="mt-1.5 font-serif text-3xl font-medium text-rose-700">
                {summary.tidakHadir}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-[#E6DDD0] bg-white p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DDD0] pb-4">
              <div>
                <h2 className="font-serif text-xl font-medium text-[#1A1816]">
                  Moderasi Ucapan &amp; Kehadiran
                </h2>
                <p className="mt-0.5 text-xs text-[#6B6257]">
                  Ucapan yang disembunyikan tidak akan tampil di halaman undangan
                  publik.
                </p>
              </div>
              <a
                href={`/api/dashboard/invitations/${invitationId}/rsvps?format=csv`}
                className="rounded-full bg-[#1A1816] px-4 py-2 text-xs font-semibold text-[#FAF7F2] transition hover:bg-[#322E2A]"
              >
                Export CSV
              </a>
            </div>

            {rsvpsList.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#6B6257]">
                Belum ada tamu yang mengisi RSVP atau ucapan.
              </p>
            ) : (
              <div className="space-y-3">
                {rsvpsList.map((rsvp) => {
                  const badge = ATTENDANCE_BADGE[rsvp.attendance];
                  return (
                    <div
                      key={rsvp.id}
                      className={`flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${
                        rsvp.isHidden
                          ? "border-[#E6DDD0] bg-[#FAF7F2] opacity-70"
                          : "border-[#E6DDD0] bg-white"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#1A1816]">
                            {rsvp.guestName}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                          >
                            {badge.label} ({rsvp.guestCount} tamu)
                          </span>
                          {rsvp.isHidden && (
                            <span className="rounded-full bg-[#F3EDE2] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6257]">
                              Disembunyikan
                            </span>
                          )}
                        </div>
                        {rsvp.message && (
                          <p className="text-sm text-[#1A1816]">
                            {rsvp.message}
                          </p>
                        )}
                        <p className="text-[11px] text-[#6B6257]">
                          {new Date(rsvp.createdAt).toLocaleString("id-ID")}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleToggleRsvpHidden(rsvp)}
                        className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                          rsvp.isHidden
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "border-[#E6DDD0] bg-[#FAF7F2] text-[#1A1816] hover:border-[#B5935B]"
                        }`}
                      >
                        {rsvp.isHidden ? "Tampilkan Kembali" : "Sembunyikan"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

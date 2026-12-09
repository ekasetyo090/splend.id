import { useState, type SyntheticEvent } from "react";
import type { GuestDto } from "@/services/dashboard/guests.service";
import type {
  DashboardRsvpDto,
  RsvpSummary,
} from "@/services/rsvp/rsvp.service";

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
    } catch {
      setStatusMessage({
        type: "error",
        text: "Terjadi gangguan jaringan saat moderasi ucapan.",
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <a
              href={`/dashboard/invitations/${invitationId}/edit`}
              className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              &larr; Kembali ke Editor
            </a>
            <span className="font-mono text-xs text-stone-500">
              /u/{slug}
            </span>
          </div>
          <h1 className="mt-2 text-xl font-bold text-stone-900">
            Manajemen Tamu &amp; Buku Tamu (RSVP)
          </h1>
        </div>

        <div className="flex rounded-xl border border-stone-200 bg-stone-50 p-1">
          <button
            type="button"
            onClick={() => setActiveTab("guests")}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
              activeTab === "guests"
                ? "bg-stone-900 text-white"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            Daftar Tamu ({guestsList.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("rsvps")}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
              activeTab === "rsvps"
                ? "bg-stone-900 text-white"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            RSVP &amp; Ucapan ({summary.total})
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            statusMessage.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* TAB 1: GUESTS & WHATSAPP */}
      {activeTab === "guests" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">Total Tamu</p>
              <p className="mt-1 text-2xl font-bold text-stone-900">
                {guestsList.length}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">Sudah Dikirim</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {sentCount}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">Belum Dikirim</p>
              <p className="mt-1 text-2xl font-bold text-amber-700">
                {guestsList.length - sentCount}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-stone-900">
                {showBulkForm ? "Impor Daftar Tamu Massal" : "Tambah Tamu Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowBulkForm((prev) => !prev)}
                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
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
                  className="w-full rounded-xl border border-stone-300 p-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={loadingAction}
                  className="rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  {loadingAction ? "Mengimpor..." : "Simpan Semua Tamu"}
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleAddSingleGuest}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4"
              >
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Nama Tamu (cth: Budi & Keluarga)"
                  className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  maxLength={30}
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="No. WA opsional (0812...)"
                  className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  maxLength={50}
                  value={guestGroup}
                  onChange={(e) => setGuestGroup(e.target.value)}
                  placeholder="Grup opsional (Keluarga/Kantor)"
                  className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={loadingAction}
                  className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  + Tambah Tamu
                </button>
              </form>
            )}
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-base font-bold text-stone-900">
                Daftar Tamu Undangan
              </h2>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, nomor, atau grup..."
                className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm sm:w-64"
              />
            </div>

            {filteredGuests.length === 0 ? (
              <p className="py-6 text-center text-sm text-stone-500">
                Belum ada tamu yang sesuai.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs uppercase tracking-wider text-stone-500">
                      <th className="py-2.5 pr-4">Nama Tamu</th>
                      <th className="py-2.5 pr-4">Grup / WA</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredGuests.map((guest) => (
                      <tr key={guest.id}>
                        <td className="py-3 pr-4">
                          <p className="font-semibold text-stone-900">
                            {guest.name}
                          </p>
                          <p className="max-w-xs truncate font-mono text-[11px] text-stone-400">
                            {guest.personalLink}
                          </p>
                        </td>
                        <td className="py-3 pr-4 text-xs text-stone-600">
                          {guest.groupLabel && (
                            <span className="mr-2 rounded-full bg-stone-100 px-2 py-0.5 font-medium">
                              {guest.groupLabel}
                            </span>
                          )}
                          {guest.phone ?? "-"}
                        </td>
                        <td className="py-3 pr-4">
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleGuestSent(guest, !guest.isSent)
                            }
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              guest.isSent
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-stone-200 bg-stone-50 text-stone-600"
                            }`}
                          >
                            {guest.isSent ? "Terkirim" : "Belum"}
                          </button>
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyPersonalLink(guest)}
                              className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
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
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              Kirim WA
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleDeleteGuest(guest.id)}
                              className="rounded-lg border border-rose-200 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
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
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">Total RSVP</p>
              <p className="mt-1 text-2xl font-bold text-stone-900">
                {summary.total}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">
                Hadir ({summary.totalGuestsAttending} orang)
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {summary.hadir}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">Masih Ragu</p>
              <p className="mt-1 text-2xl font-bold text-amber-700">
                {summary.ragu}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-stone-500">Tidak Hadir</p>
              <p className="mt-1 text-2xl font-bold text-rose-700">
                {summary.tidakHadir}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Moderasi Ucapan &amp; Kehadiran
                </h2>
                <p className="text-xs text-stone-500">
                  Ucapan yang disembunyikan tidak akan tampil di halaman undangan
                  publik.
                </p>
              </div>
              <a
                href={`/api/dashboard/invitations/${invitationId}/rsvps?format=csv`}
                className="rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
              >
                Export CSV
              </a>
            </div>

            {rsvpsList.length === 0 ? (
              <p className="py-6 text-center text-sm text-stone-500">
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
                          ? "border-stone-200 bg-stone-100 opacity-70"
                          : "border-stone-200 bg-white"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-stone-900">
                            {rsvp.guestName}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                          >
                            {badge.label} ({rsvp.guestCount} tamu)
                          </span>
                          {rsvp.isHidden && (
                            <span className="rounded-full bg-stone-300 px-2 py-0.5 text-[10px] font-bold uppercase text-stone-700">
                              Disembunyikan
                            </span>
                          )}
                        </div>
                        {rsvp.message && (
                          <p className="text-sm text-stone-700">
                            {rsvp.message}
                          </p>
                        )}
                        <p className="text-[11px] text-stone-400">
                          {new Date(rsvp.createdAt).toLocaleString("id-ID")}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleToggleRsvpHidden(rsvp)}
                        className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          rsvp.isHidden
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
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

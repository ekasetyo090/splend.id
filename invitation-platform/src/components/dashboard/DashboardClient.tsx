import { useEffect, useState, type SyntheticEvent } from "react";
import { validateSlug } from "@/core/security/slug";
import type { InvitationDto } from "@/services/dashboard/invitations.service";
import type { OrderDto, PlanDto } from "@/services/payment/payment.service";
import type { TemplateMetadata } from "@/templates/registry";
import CheckoutModal from "./CheckoutModal";

interface DashboardClientProps {
  initialInvitations: InvitationDto[];
  templates: TemplateMetadata[];
  plans?: PlanDto[];
  initialOrders?: OrderDto[];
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
  initialTemplateId,
  initialPlanId,
}: DashboardClientProps) {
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

  useEffect(() => {
    setHydrated(true);
  }, []);
  const [checkoutInvitation, setCheckoutInvitation] =
    useState<InvitationDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const templateMap = new Map<string, TemplateMetadata>(
    templates.map((t) => [t.id, t]),
  );
  const slugValidation = slug ? validateSlug(slug) : null;

  async function handleCreate(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const check = validateSlug(slug);
    if (!check.valid) {
      setError(check.reason);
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
        setError(body.error?.message ?? "Gagal membuat undangan baru.");
        return;
      }

      window.location.href = `/dashboard/invitations/${body.data.invitation.id}/edit`;
    } catch {
      setError("Terjadi gangguan jaringan saat membuat undangan.");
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
        setError(body.error?.message ?? "Gagal menghapus draft.");
        return;
      }
      setItems((prev) => prev.filter((item) => item.id !== invitation.id));
    } catch {
      setError("Gagal menghubungi server saat menghapus draft.");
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

      {error && (
        <div className="border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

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
                <span className="shrink-0 px-3.5 text-sm text-[#6B6257]">splend.id/u/</span>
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
                      Rp {ord.amountIdr.toLocaleString("id-ID")}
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
          defaultPlanId={initialPlanId}
          onClose={() => setCheckoutInvitation(null)}
        />
      )}
    </div>
  );
}

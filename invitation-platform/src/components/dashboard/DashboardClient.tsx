import { useState, type SyntheticEvent } from "react";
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
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  published: {
    label: "Aktif (Published)",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  expired: {
    label: "Kadaluarsa",
    className: "bg-rose-100 text-rose-800 border-rose-200",
  },
  archived: {
    label: "Diarsipkan",
    className: "bg-stone-200 text-stone-700 border-stone-300",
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
  const [deletingId, setDeletingId] = useState<string | null>(null);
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
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">
            Undangan Saya
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Kelola desain, data mempelai, daftar tamu WhatsApp, dan ucapan RSVP.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowCreateModal((prev) => !prev);
          }}
          className="inline-flex items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-stone-800"
        >
          {showCreateModal ? "Tutup Form Buat Baru" : "+ Buat Undangan Baru"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {showCreateModal && (
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-stone-900">
            Buat Undangan Digital Baru
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            Pilih salah satu dari 6 template di bawah ini. Anda dapat mengganti
            template kapan saja tanpa mengetik ulang data.
          </p>

          <form onSubmit={handleCreate} className="mt-5 space-y-6">
            <div>
              <span className="block text-sm font-medium text-stone-700">
                1. Pilih Template
              </span>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {templates.map((tpl) => {
                  const selected = tpl.id === selectedTemplateId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`flex flex-col overflow-hidden rounded-xl border text-left transition ${
                        selected
                          ? "border-stone-900 ring-2 ring-stone-900/15"
                          : "border-stone-200 hover:border-stone-300"
                      }`}
                    >
                      <div className="aspect-[16/10] w-full overflow-hidden bg-stone-100">
                        <img
                          src={tpl.thumbnailUrl}
                          alt={tpl.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-3">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-stone-900">
                              {tpl.name}
                            </span>
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-stone-600">
                              {tpl.category}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-stone-500">
                            {tpl.description}
                          </p>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-xs">
                          <span
                            className={
                              selected
                                ? "font-semibold text-stone-900"
                                : "text-stone-400"
                            }
                          >
                            {selected ? "✓ Dipilih" : "Klik untuk memilih"}
                          </span>
                          <a
                            href={`/demo/${tpl.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(ev) => ev.stopPropagation()}
                            className="font-medium text-amber-700 hover:underline"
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
                className="block text-sm font-medium text-stone-700"
              >
                2. Tentukan URL Slug Undangan
              </label>
              <div className="mt-1.5 flex items-center rounded-lg border border-stone-300 bg-stone-50 focus-within:border-stone-900 focus-within:bg-white">
                <span className="px-3 text-sm text-stone-500">/u/</span>
                <input
                  id="create-slug"
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => setSlug(sanitizeSlugInput(e.target.value))}
                  placeholder="chyntia-rian-2027"
                  className="w-full rounded-r-lg bg-transparent py-2 pr-3 text-sm text-stone-900 focus:outline-none"
                />
              </div>
              {slugValidation && !slugValidation.valid && (
                <p className="mt-1 text-xs text-rose-600">
                  {slugValidation.reason}
                </p>
              )}
              <p className="mt-1 text-xs text-stone-500">
                Hanya huruf kecil (a-z), angka (0-9), dan tanda hubung (-), 3–60
                karakter.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={creating || !slug}
                className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50"
              >
                {creating ? "Membuat Draft..." : "Buat & Buka Editor"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                Batal
              </button>
            </div>
          </form>
        </section>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <p className="text-base font-medium text-stone-700">
            Belum ada undangan yang dibuat.
          </p>
          <p className="mt-1 text-sm text-stone-500">
            Klik tombol &ldquo;+ Buat Undangan Baru&rdquo; di atas untuk mulai
            membuat undangan digital pertama Anda.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((inv) => {
            const tpl = templateMap.get(inv.templateId);
            const badge = STATUS_BADGE[inv.status];
            const pairName = `${inv.data.couple.bride.nickName} & ${inv.data.couple.groom.nickName}`;

            return (
              <article
                key={inv.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition hover:shadow-md"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-stone-100">
                  <img
                    src={
                      tpl?.thumbnailUrl ??
                      "/templates/the-wedding-times/asset/cover.webp"
                    }
                    alt={tpl?.name ?? inv.templateId}
                    className="h-full w-full object-cover"
                  />
                  <span
                    className={`absolute top-3 left-3 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
                      {tpl?.name ?? inv.templateId}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-stone-900">
                      {pairName}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-stone-500">
                      /u/{inv.slug}
                    </p>
                    {inv.expiresAt && (
                      <p className="mt-2 text-xs text-stone-500">
                        Aktif hingga:{" "}
                        {new Date(inv.expiresAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
                    <a
                      href={`/dashboard/invitations/${inv.id}/edit`}
                      className="flex-1 rounded-lg bg-stone-900 px-3 py-2 text-center text-xs font-semibold text-white transition hover:bg-stone-800"
                    >
                      Edit Undangan
                    </a>
                    <a
                      href={`/dashboard/invitations/${inv.id}/guests`}
                      className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-center text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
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
                      className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-50"
                    >
                      {inv.status === "published" ? "Lihat Live" : "Preview"}
                    </a>
                    {plans.length > 0 && inv.status !== "archived" && (
                      <button
                        type="button"
                        onClick={() => setCheckoutInvitation(inv)}
                        className="w-full rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-700"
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
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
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
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-stone-900">
            Riwayat Pembayaran
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            Klik kode order untuk memeriksa status pembayaran atau menyelesaikan tagihan yang tertunda.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 text-stone-500">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Kode Order</th>
                  <th className="py-2 pr-4 font-semibold">Undangan</th>
                  <th className="py-2 pr-4 font-semibold">Paket</th>
                  <th className="py-2 pr-4 font-semibold">Nominal</th>
                  <th className="py-2 pr-4 font-semibold">Metode</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-stone-800">
                {initialOrders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-3 pr-4 font-mono font-semibold">
                      {ord.orderCode}
                    </td>
                    <td className="py-3 pr-4">/u/{ord.invitationSlug}</td>
                    <td className="py-3 pr-4">
                      {ord.planName} ({ord.orderType === "renewal" ? "Perpanjang" : "Aktivasi"})
                    </td>
                    <td className="py-3 pr-4 font-semibold">
                      Rp {ord.amountIdr.toLocaleString("id-ID")}
                    </td>
                    <td className="py-3 pr-4">{ord.paymentMethod}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                          ord.status === "paid"
                            ? "bg-emerald-100 text-emerald-800"
                            : ord.status === "pending"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {ord.status}
                      </span>
                    </td>
                    <td className="py-3">
                      <a
                        href={`/dashboard/orders/${encodeURIComponent(ord.orderCode)}`}
                        className="font-semibold text-amber-700 hover:underline"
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

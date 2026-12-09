import { useEffect, useRef, useState } from "react";
import {
  InvitationDataSchema,
  THEME_PRESET_IDS,
  type EventItemData,
  type GiftAccountData,
  type InvitationData,
  type PersonData,
  type StoryItemData,
  type ThemePresetId,
} from "@/core/schemas/invitation";
import type {
  InvitationDto,
  MediaAssetDto,
  PlanLimits,
} from "@/services/dashboard/invitations.service";
import type { PlanDto } from "@/services/payment/payment.service";
import type { TemplateMetadata } from "@/templates/registry";
import CheckoutModal from "./CheckoutModal";
import { compressImageToWebP } from "./image-compress";

interface InvitationEditorProps {
  initialInvitation: InvitationDto;
  initialMediaAssets: MediaAssetDto[];
  limits: PlanLimits;
  templates: TemplateMetadata[];
  plans?: PlanDto[];
}

type EditorTab =
  | "template"
  | "meta"
  | "couple"
  | "events"
  | "gallery"
  | "stories"
  | "gifts"
  | "settings";

const TABS: Array<{ id: EditorTab; label: string }> = [
  { id: "template", label: "Template" },
  { id: "meta", label: "Cover & Info" },
  { id: "couple", label: "Mempelai" },
  { id: "events", label: "Acara" },
  { id: "gallery", label: "Galeri" },
  { id: "stories", label: "Love Story" },
  { id: "gifts", label: "Amplop" },
  { id: "settings", label: "Pengaturan" },
];

const BANK_OPTIONS = [
  "BCA",
  "MANDIRI",
  "BRI",
  "BNI",
  "BSI",
  "GOPAY",
  "OVO",
  "DANA",
  "SHOPEEPAY",
  "CIMB",
  "DANAMON",
  "OCBC",
  "PERMATA",
  "QRIS",
];

function stripEmptyOptionalStrings(data: InvitationData): InvitationData {
  const cleanOpt = (val: string | undefined): string | undefined => {
    const trimmed = val?.trim();
    return trimmed ? trimmed : undefined;
  };

  return {
    meta: {
      title: data.meta.title.trim(),
      openingQuote: data.meta.openingQuote.trim(),
      coverImageUrl: cleanOpt(data.meta.coverImageUrl),
      musicUrl: cleanOpt(data.meta.musicUrl),
    },
    couple: {
      groom: {
        ...data.couple.groom,
        fullName: data.couple.groom.fullName.trim(),
        nickName: data.couple.groom.nickName.trim(),
        parentsInfo: data.couple.groom.parentsInfo.trim(),
        instagram: cleanOpt(data.couple.groom.instagram),
        photoUrl: cleanOpt(data.couple.groom.photoUrl),
      },
      bride: {
        ...data.couple.bride,
        fullName: data.couple.bride.fullName.trim(),
        nickName: data.couple.bride.nickName.trim(),
        parentsInfo: data.couple.bride.parentsInfo.trim(),
        instagram: cleanOpt(data.couple.bride.instagram),
        photoUrl: cleanOpt(data.couple.bride.photoUrl),
      },
    },
    events: data.events.map((ev) => ({
      title: ev.title.trim(),
      dateIso: ev.dateIso.trim(),
      startTime: ev.startTime.trim(),
      endTime: cleanOpt(ev.endTime),
      venueName: ev.venueName.trim(),
      address: ev.address.trim(),
      mapsUrl: cleanOpt(ev.mapsUrl),
    })),
    gallery: data.gallery.map((u) => u.trim()).filter(Boolean),
    stories: data.stories.map((st) => ({
      year: st.year.trim(),
      title: st.title.trim(),
      description: st.description.trim(),
      photoUrl: cleanOpt(st.photoUrl),
    })),
    gifts: {
      enabled: data.gifts.enabled,
      accounts: data.gifts.accounts.map((acc) => ({
        bankOrWallet: acc.bankOrWallet.trim(),
        accountNumber: acc.accountNumber.trim(),
        accountHolder: acc.accountHolder.trim(),
      })),
      shippingAddress: cleanOpt(data.gifts.shippingAddress),
    },
    settings: {
      themePreset: data.settings.themePreset,
      themeMode: data.settings.themeMode,
      rsvpEnabled: data.settings.rsvpEnabled,
      showWishes: data.settings.showWishes,
      whatsappMessageTemplate: data.settings.whatsappMessageTemplate,
    },
  };
}

export default function InvitationEditor({
  initialInvitation,
  initialMediaAssets,
  limits,
  templates,
  plans = [],
}: InvitationEditorProps) {
  const [invitation, setInvitation] = useState<InvitationDto>(initialInvitation);
  const [templateId, setTemplateId] = useState<string>(
    initialInvitation.templateId,
  );
  const [slug, setSlug] = useState<string>(initialInvitation.slug);
  const [data, setData] = useState<InvitationData>(initialInvitation.data);
  const [mediaAssets, setMediaAssets] =
    useState<MediaAssetDto[]>(initialMediaAssets);

  const [activeTab, setActiveTab] = useState<EditorTab>("template");
  const [mobilePane, setMobilePane] = useState<"editor" | "preview">("editor");
  const [previewViewport, setPreviewViewport] = useState<"mobile" | "desktop">(
    "mobile",
  );
  const [previewHtml, setPreviewHtml] = useState<string>("");
  const [previewLoading, setPreviewLoading] = useState<boolean>(true);

  const [saving, setSaving] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const previewAbortRef = useRef<AbortController | null>(null);

  const imageAssets = mediaAssets.filter((a) => a.assetType === "image");

  function updateData(updater: (prev: InvitationData) => InvitationData) {
    setData((prev) => updater(prev));
    setDirty(true);
  }

  // Real-time debounced Live Preview via SSR endpoint
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      previewAbortRef.current?.abort();
      const controller = new AbortController();
      previewAbortRef.current = controller;
      setPreviewLoading(true);

      try {
        const cleaned = stripEmptyOptionalStrings(data);
        const parsed = InvitationDataSchema.safeParse(cleaned);
        const res = await fetch(
          `/dashboard/invitations/${invitation.id}/preview`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              templateId,
              data: parsed.success ? parsed.data : undefined,
            }),
            signal: controller.signal,
          },
        );
        if (res.ok) {
          const html = await res.text();
          setPreviewHtml(html);
        }
      } catch {
        // Ignore aborted preview fetches
      } finally {
        if (!controller.signal.aborted) {
          setPreviewLoading(false);
        }
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [invitation.id, templateId, data]);

  async function saveChanges(overrides?: {
    templateId?: string;
    data?: InvitationData;
  }) {
    setStatusMessage(null);
    const nextTemplateId = overrides?.templateId ?? templateId;
    const cleanedData = stripEmptyOptionalStrings(overrides?.data ?? data);
    const validation = InvitationDataSchema.safeParse(cleanedData);

    if (!validation.success) {
      const issue = validation.error.issues[0];
      setStatusMessage({
        type: "error",
        text: `Validasi gagal (${issue?.path.join(".") || "form"}): ${issue?.message ?? "Periksa kembali isian Anda."}`,
      });
      return false;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/dashboard/invitations/${invitation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: nextTemplateId,
          slug: slug.trim(),
          data: validation.data,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { invitation: InvitationDto };
        error?: { message: string };
      };

      if (!res.ok || !body.ok || !body.data) {
        setStatusMessage({
          type: "error",
          text: body.error?.message ?? "Gagal menyimpan perubahan.",
        });
        return false;
      }

      setInvitation(body.data.invitation);
      setData(body.data.invitation.data);
      setTemplateId(body.data.invitation.templateId);
      setSlug(body.data.invitation.slug);
      setDirty(false);
      setStatusMessage({
        type: "success",
        text: "Perubahan undangan berhasil disimpan.",
      });
      return true;
    } catch {
      setStatusMessage({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menyimpan.",
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleOneClickTemplateSwitch(nextTplId: string) {
    setTemplateId(nextTplId);
    const tplName =
      templates.find((t) => t.id === nextTplId)?.name ?? nextTplId;
    const ok = await saveChanges({ templateId: nextTplId });
    if (ok) {
      setStatusMessage({
        type: "success",
        text: `Template diganti ke "${tplName}" dan langsung tersimpan.`,
      });
    }
  }

  async function uploadImageFile(
    rawFile: File,
    slotKey: string,
  ): Promise<MediaAssetDto | null> {
    setUploadingKey(slotKey);
    setStatusMessage(null);

    try {
      const compressed = await compressImageToWebP(rawFile);
      const formData = new FormData();
      formData.append("file", compressed);

      const res = await fetch(
        `/api/dashboard/invitations/${invitation.id}/media`,
        {
          method: "POST",
          body: formData,
        },
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { asset: MediaAssetDto };
        error?: { message: string };
      };

      if (!res.ok || !body.ok || !body.data) {
        setStatusMessage({
          type: "error",
          text: body.error?.message ?? "Upload foto ke R2 gagal.",
        });
        return null;
      }

      const uploaded = body.data.asset;
      setMediaAssets((prev) => [uploaded, ...prev]);
      setStatusMessage({
        type: "success",
        text: `Foto berhasil dikompres ke WebP (${Math.round(uploaded.sizeBytes / 1024)} KB) dan diunggah.`,
      });
      return uploaded;
    } catch (err) {
      setStatusMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memproses atau mengunggah gambar.",
      });
      return null;
    } finally {
      setUploadingKey(null);
    }
  }

  async function uploadAudioFile(rawFile: File) {
    setUploadingKey("music");
    setStatusMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", rawFile);
      const res = await fetch(
        `/api/dashboard/invitations/${invitation.id}/media`,
        {
          method: "POST",
          body: formData,
        },
      );
      const body = (await res.json()) as {
        ok: boolean;
        data?: { asset: MediaAssetDto };
        error?: { message: string };
      };
      if (!res.ok || !body.ok || !body.data) {
        setStatusMessage({
          type: "error",
          text: body.error?.message ?? "Upload audio gagal.",
        });
        return;
      }
      const uploaded = body.data.asset;
      setMediaAssets((prev) => [uploaded, ...prev]);
      updateData((prev) => ({
        ...prev,
        meta: { ...prev.meta, musicUrl: uploaded.url },
      }));
      setStatusMessage({
        type: "success",
        text: "Musik latar MP3 berhasil diunggah.",
      });
    } catch {
      setStatusMessage({
        type: "error",
        text: "Gagal mengunggah file audio.",
      });
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleDeleteAsset(asset: MediaAssetDto) {
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/dashboard/invitations/${invitation.id}/media/${asset.id}`,
        { method: "DELETE" },
      );
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setStatusMessage({
          type: "error",
          text: body.error?.message ?? "Gagal menghapus aset R2.",
        });
        return;
      }

      setMediaAssets((prev) => prev.filter((item) => item.id !== asset.id));
      updateData((prev) => ({
        ...prev,
        meta: {
          ...prev.meta,
          coverImageUrl:
            prev.meta.coverImageUrl === asset.url
              ? undefined
              : prev.meta.coverImageUrl,
          musicUrl:
            prev.meta.musicUrl === asset.url ? undefined : prev.meta.musicUrl,
        },
        couple: {
          bride: {
            ...prev.couple.bride,
            photoUrl:
              prev.couple.bride.photoUrl === asset.url
                ? undefined
                : prev.couple.bride.photoUrl,
          },
          groom: {
            ...prev.couple.groom,
            photoUrl:
              prev.couple.groom.photoUrl === asset.url
                ? undefined
                : prev.couple.groom.photoUrl,
          },
        },
        gallery: prev.gallery.filter((u) => u !== asset.url),
        stories: prev.stories.map((st) =>
          st.photoUrl === asset.url ? { ...st, photoUrl: undefined } : st,
        ),
      }));
      setStatusMessage({
        type: "success",
        text: "Aset media dihapus dari R2.",
      });
    } catch {
      setStatusMessage({
        type: "error",
        text: "Gagal menghubungi server saat menghapus media.",
      });
    }
  }

  function updatePerson(
    role: "bride" | "groom",
    patch: Partial<PersonData>,
  ) {
    updateData((prev) => ({
      ...prev,
      couple: {
        ...prev.couple,
        [role]: { ...prev.couple[role], ...patch },
      },
    }));
  }

  function updateEvent(index: number, patch: Partial<EventItemData>) {
    updateData((prev) => ({
      ...prev,
      events: prev.events.map((ev, i) => (i === index ? { ...ev, ...patch } : ev)),
    }));
  }

  function updateStory(index: number, patch: Partial<StoryItemData>) {
    updateData((prev) => ({
      ...prev,
      stories: prev.stories.map((st, i) => (i === index ? { ...st, ...patch } : st)),
    }));
  }

  function updateGiftAccount(index: number, patch: Partial<GiftAccountData>) {
    updateData((prev) => ({
      ...prev,
      gifts: {
        ...prev.gifts,
        accounts: prev.gifts.accounts.map((acc, i) =>
          i === index ? { ...acc, ...patch } : acc,
        ),
      },
    }));
  }

  function resolveEditorImageSrc(url: string | undefined): string | null {
    if (!url) return null;
    const matched = mediaAssets.find((a) => a.url === url);
    if (matched) return matched.previewUrl;
    return url;
  }

  return (
    <div className="w-full space-y-4 sm:space-y-5">
      {/* Top Workspace Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <a
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-4 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
          >
            &larr; Dashboard
          </a>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-serif text-xl font-medium tracking-tight text-[#1A1816]">
                Editor <span className="italic text-[#9E7B42]">Undangan</span>
              </h1>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                  invitation.status === "published"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-[#E6DDD0] bg-[#F3EDE2] text-[#9E7B42]"
                }`}
              >
                {invitation.status}
              </span>
              {dirty && (
                <span className="text-xs font-medium text-[#9E7B42]">
                  &bull; Belum disimpan
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-[#6B6257]">
              Slug: <code className="font-mono text-[#1A1816]">/u/{slug}</code> &middot; Kuota foto:{" "}
              <span className="font-medium text-[#1A1816]">{imageAssets.length}/{limits.maxPhotos}</span> ({limits.planName})
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <a
            href={`/dashboard/invitations/${invitation.id}/guests`}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-center text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
          >
            Kelola Tamu &amp; RSVP
          </a>
          <a
            href={`/dashboard/invitations/${invitation.id}/preview`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-center text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B]"
          >
            Preview Penuh &nearr;
          </a>
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveChanges()}
            className="col-span-2 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1A1816] px-4 text-xs font-semibold text-[#FAF7F2] transition hover:bg-[#322E2A] disabled:opacity-50 sm:col-span-1"
          >
            {saving ? "Menyimpan..." : "Simpan Perubahan"}
          </button>
          {plans.length > 0 && invitation.status !== "archived" && (
            <button
              type="button"
              onClick={() => setShowCheckoutModal(true)}
              className="col-span-2 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#B5935B] bg-[#B5935B] px-4 text-xs font-semibold text-white transition hover:bg-[#9E7B42] sm:col-span-1"
            >
              {invitation.status === "draft"
                ? "Aktifkan & Bayar"
                : "Perpanjang Paket"}
            </button>
          )}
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

      {/* Sticky Mobile & Tablet Pane Switcher (< lg) */}
      <div className="sticky top-[69px] z-20 flex w-full rounded-full border border-[#E6DDD0] bg-[#FAF7F2]/95 p-1 backdrop-blur-md lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane("editor")}
          className={`min-h-[44px] flex-1 rounded-full text-xs font-semibold transition ${
            mobilePane === "editor"
              ? "bg-[#1A1816] text-[#FAF7F2]"
              : "text-[#6B6257]"
          }`}
        >
          Edit Data
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("preview")}
          className={`min-h-[44px] flex-1 rounded-full text-xs font-semibold transition ${
            mobilePane === "preview"
              ? "bg-[#1A1816] text-[#FAF7F2]"
              : "text-[#6B6257]"
          }`}
        >
          Live Preview
        </button>
      </div>

      {/* Main Full-Bleed Split Workspace */}
      <div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Form Editor */}
        <div
          className={`min-w-0 space-y-4 lg:col-span-7 ${
            mobilePane === "preview" ? "hidden lg:block" : ""
          }`}
        >
          {/* Section Tabs */}
          <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[#E6DDD0] bg-white p-2">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? "bg-[#1A1816] text-[#FAF7F2]"
                    : "text-[#6B6257] hover:bg-[#FAF7F2] hover:text-[#1A1816]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-[#E6DDD0] bg-white p-4 sm:p-6">
            {/* TAB: 1-Click Template Switcher */}
            {activeTab === "template" && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    Ganti Template (1 Klik)
                  </h2>
                  <p className="text-xs text-stone-500">
                    Seluruh 6 template memakai kontrak data standar yang sama.
                    Klik template mana saja untuk langsung mengganti tampilan.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {templates.map((tpl) => {
                    const isActive = tpl.id === templateId;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        disabled={saving}
                        onClick={() => void handleOneClickTemplateSwitch(tpl.id)}
                        className={`flex items-start gap-3 rounded-xl border p-3 text-left transition ${
                          isActive
                            ? "border-stone-900 bg-stone-50 ring-2 ring-stone-900/15"
                            : "border-stone-200 hover:border-stone-300"
                        }`}
                      >
                        <img
                          src={tpl.thumbnailUrl}
                          alt={tpl.name}
                          className="h-16 w-20 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-sm font-semibold text-stone-900">
                              {tpl.name}
                            </span>
                            {isActive && (
                              <span className="rounded-full bg-stone-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                                Aktif
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] uppercase tracking-wider text-stone-500">
                            {tpl.category}
                          </span>
                          <p className="mt-1 line-clamp-2 text-xs text-stone-500">
                            {tpl.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="editor-theme-preset"
                      className="block text-xs font-semibold text-stone-700"
                    >
                      Palet Tema Warna (Theme Preset)
                    </label>
                    <select
                      id="editor-theme-preset"
                      value={data.settings.themePreset ?? "classic"}
                      onChange={(e) =>
                        updateData((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            themePreset: e.target.value as ThemePresetId,
                          },
                        }))
                      }
                      className="mt-1.5 min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-800"
                    >
                      {THEME_PRESET_IDS.map((preset) => (
                        <option key={preset} value={preset}>
                          {preset}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="editor-theme-mode"
                      className="block text-xs font-semibold text-stone-700"
                    >
                      Mode Tampilan
                    </label>
                    <select
                      id="editor-theme-mode"
                      value={data.settings.themeMode ?? "light"}
                      onChange={(e) =>
                        updateData((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            themeMode: e.target.value as "light" | "dark",
                          },
                        }))
                      }
                      className="mt-1.5 min-h-[40px] w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-800"
                    >
                      <option value="light">Light (Terang)</option>
                      <option value="dark">Dark (Gelap)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: Meta & Cover */}
            {activeTab === "meta" && (
              <div className="space-y-4">
                <h2 className="text-base font-bold text-stone-900">
                  Informasi Dasar, Cover &amp; Musik
                </h2>

                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Slug URL Publik (`/u/{slug}`)
                  </label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9-]+/g, "-"),
                      );
                      setDirty(true);
                    }}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Judul Undangan (Title &amp; OpenGraph WhatsApp)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={data.meta.title}
                    onChange={(e) =>
                      updateData((prev) => ({
                        ...prev,
                        meta: { ...prev.meta, title: e.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Kutipan Pembuka
                  </label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={data.meta.openingQuote}
                    onChange={(e) =>
                      updateData((prev) => ({
                        ...prev,
                        meta: { ...prev.meta, openingQuote: e.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <label className="block text-xs font-semibold text-stone-700">
                    Foto Cover Utama (Otomatis kompres WebP)
                  </label>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    {data.meta.coverImageUrl && (
                      <img
                        src={
                          resolveEditorImageSrc(data.meta.coverImageUrl) ?? ""
                        }
                        alt="Cover Preview"
                        className="h-16 w-24 rounded-lg border border-stone-200 object-cover"
                      />
                    )}
                    <label className="cursor-pointer rounded-lg bg-stone-900 px-3 py-2 text-xs font-semibold text-white hover:bg-stone-800">
                      {uploadingKey === "cover"
                        ? "Mengompres & Mengunggah..."
                        : "Upload Foto Cover"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={uploadingKey !== null}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (!file) return;
                          const asset = await uploadImageFile(file, "cover");
                          if (asset) {
                            updateData((prev) => ({
                              ...prev,
                              meta: { ...prev.meta, coverImageUrl: asset.url },
                            }));
                          }
                        }}
                      />
                    </label>
                    {data.meta.coverImageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          updateData((prev) => ({
                            ...prev,
                            meta: { ...prev.meta, coverImageUrl: undefined },
                          }))
                        }
                        className="rounded-lg border border-stone-300 px-3 py-2 text-xs text-stone-600 hover:bg-white"
                      >
                        Pakai Default Template
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <label className="block text-xs font-semibold text-stone-700">
                    Musik Latar (MP3 maks 5 MB atau URL `https://`)
                  </label>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="url"
                      value={data.meta.musicUrl ?? ""}
                      placeholder="https://..."
                      onChange={(e) =>
                        updateData((prev) => ({
                          ...prev,
                          meta: {
                            ...prev.meta,
                            musicUrl: e.target.value || undefined,
                          },
                        }))
                      }
                      className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    />
                    {limits.allowCustomMusic && (
                      <label className="cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-2 text-center text-xs font-semibold text-stone-700 hover:bg-stone-100">
                        {uploadingKey === "music"
                          ? "Mengunggah..."
                          : "Upload MP3"}
                        <input
                          type="file"
                          accept="audio/mpeg,.mp3"
                          className="hidden"
                          disabled={uploadingKey !== null}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (file) await uploadAudioFile(file);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: Couple */}
            {activeTab === "couple" && (
              <div className="space-y-6">
                <h2 className="text-base font-bold text-stone-900">
                  Data Mempelai
                </h2>

                {(
                  [
                    { role: "bride", label: "Mempelai Wanita" },
                    { role: "groom", label: "Mempelai Pria" },
                  ] as const
                ).map(({ role, label }) => {
                  const person = data.couple[role];
                  return (
                    <div
                      key={role}
                      className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4"
                    >
                      <h3 className="text-sm font-bold text-stone-900">
                        {label}
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-stone-700">
                            Nama Lengkap
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={person.fullName}
                            onChange={(e) =>
                              updatePerson(role, { fullName: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-stone-700">
                            Nama Panggilan
                          </label>
                          <input
                            type="text"
                            maxLength={40}
                            value={person.nickName}
                            onChange={(e) =>
                              updatePerson(role, { nickName: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-700">
                          Keterangan Orang Tua
                        </label>
                        <input
                          type="text"
                          maxLength={200}
                          value={person.parentsInfo}
                          onChange={(e) =>
                            updatePerson(role, { parentsInfo: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-stone-700">
                            Instagram (opsional)
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            placeholder="@username"
                            value={person.instagram ?? ""}
                            onChange={(e) =>
                              updatePerson(role, { instagram: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-stone-700">
                            Foto Profil (WebP otomatis)
                          </label>
                          <div className="mt-1 flex items-center gap-2">
                            {person.photoUrl && (
                              <img
                                src={resolveEditorImageSrc(person.photoUrl) ?? ""}
                                alt={person.nickName}
                                className="h-10 w-10 rounded-full border border-stone-300 object-cover"
                              />
                            )}
                            <label className="cursor-pointer rounded-lg bg-stone-900 px-3 py-2 text-xs font-semibold text-white hover:bg-stone-800">
                              {uploadingKey === role
                                ? "Mengunggah..."
                                : "Upload Foto"}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                disabled={uploadingKey !== null}
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  if (!file) return;
                                  const asset = await uploadImageFile(file, role);
                                  if (asset) {
                                    updatePerson(role, { photoUrl: asset.url });
                                  }
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB: Events */}
            {activeTab === "events" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-stone-900">
                      Jadwal Acara ({data.events.length}/5)
                    </h2>
                    <p className="text-xs text-stone-500">
                      Minimal 1 acara dan maksimal 5 acara.
                    </p>
                  </div>
                  {data.events.length < 5 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateData((prev) => ({
                          ...prev,
                          events: [
                            ...prev.events,
                            {
                              title: "Acara Tambahan",
                              dateIso:
                                prev.events[0]?.dateIso ?? "2027-08-15",
                              startTime: "19:00 WIB",
                              endTime: "21:00 WIB",
                              venueName: "Nama Lokasi",
                              address: "Alamat lengkap lokasi",
                            },
                          ],
                        }))
                      }
                      className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      + Tambah Acara
                    </button>
                  )}
                </div>

                <div className="space-y-4">
                  {data.events.map((ev, idx) => (
                    <div
                      key={idx}
                      className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
                          Acara #{idx + 1}
                        </span>
                        {data.events.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateData((prev) => ({
                                ...prev,
                                events: prev.events.filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-xs font-medium text-rose-600 hover:underline"
                          >
                            Hapus
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-stone-700">
                            Nama Acara
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={ev.title}
                            onChange={(e) =>
                              updateEvent(idx, { title: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-stone-700">
                            Tanggal
                          </label>
                          <input
                            type="date"
                            value={ev.dateIso}
                            onChange={(e) =>
                              updateEvent(idx, { dateIso: e.target.value })
                            }
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-stone-700">
                            Jam Mulai
                          </label>
                          <input
                            type="text"
                            maxLength={20}
                            value={ev.startTime}
                            onChange={(e) =>
                              updateEvent(idx, { startTime: e.target.value })
                            }
                            placeholder="08:00 WIB"
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-stone-700">
                            Jam Selesai (opsional)
                          </label>
                          <input
                            type="text"
                            maxLength={20}
                            value={ev.endTime ?? ""}
                            onChange={(e) =>
                              updateEvent(idx, { endTime: e.target.value })
                            }
                            placeholder="10:00 WIB / Selesai"
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-700">
                          Nama Gedung / Lokasi
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={ev.venueName}
                          onChange={(e) =>
                            updateEvent(idx, { venueName: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-700">
                          Alamat Lengkap
                        </label>
                        <textarea
                          rows={2}
                          maxLength={300}
                          value={ev.address}
                          onChange={(e) =>
                            updateEvent(idx, { address: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-700">
                          Link Google Maps (wajib `https://`)
                        </label>
                        <input
                          type="url"
                          placeholder="https://maps.google.com/?q=..."
                          value={ev.mapsUrl ?? ""}
                          onChange={(e) =>
                            updateEvent(idx, { mapsUrl: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: Gallery & R2 Media */}
            {activeTab === "gallery" && (
              <div className="space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-stone-900">
                      Galeri Foto ({data.gallery.length}/{limits.maxPhotos})
                    </h2>
                    <p className="text-xs text-stone-500">
                      Foto dikompres ke WebP di browser sebelum diunggah ke R2.
                      Aset R2 terpakai: {imageAssets.length}/{limits.maxPhotos}.
                    </p>
                  </div>

                  <label className="cursor-pointer rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800">
                    {uploadingKey === "gallery"
                      ? "Mengunggah..."
                      : "+ Upload Foto Galeri"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      disabled={
                        uploadingKey !== null ||
                        imageAssets.length >= limits.maxPhotos
                      }
                      onChange={async (e) => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = "";
                        for (const file of files) {
                          const asset = await uploadImageFile(file, "gallery");
                          if (asset) {
                            updateData((prev) => ({
                              ...prev,
                              gallery:
                                prev.gallery.length < limits.maxPhotos
                                  ? [...prev.gallery, asset.url]
                                  : prev.gallery,
                            }));
                          }
                        }
                      }}
                    />
                  </label>
                </div>

                {data.gallery.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-xs text-stone-500">
                    Belum ada foto kustom di galeri. Template akan menampilkan
                    foto ilustrasi bawaan sampai Anda mengunggah foto galeri.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {data.gallery.map((imgUrl, idx) => (
                      <div
                        key={`${imgUrl}-${idx}`}
                        className="group relative overflow-hidden rounded-xl border border-stone-200 bg-stone-100"
                      >
                        <img
                          src={resolveEditorImageSrc(imgUrl) ?? imgUrl}
                          alt={`Galeri #${idx + 1}`}
                          className="aspect-square w-full object-cover"
                        />
                        <div className="flex items-center justify-between gap-1 bg-white p-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              updateData((prev) => ({
                                ...prev,
                                meta: { ...prev.meta, coverImageUrl: imgUrl },
                              }))
                            }
                            className="font-medium text-stone-700 hover:underline"
                          >
                            Jadikan Cover
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateData((prev) => ({
                                ...prev,
                                gallery: prev.gallery.filter((_, i) => i !== idx),
                              }))
                            }
                            className="font-medium text-rose-600 hover:underline"
                          >
                            Lepas
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {mediaAssets.length > 0 && (
                  <div className="border-t border-stone-200 pt-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                      File Tersimpan di Cloudflare R2 ({mediaAssets.length})
                    </h3>
                    <div className="mt-2 space-y-2">
                      {mediaAssets.map((asset) => (
                        <div
                          key={asset.id}
                          className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-3 overflow-hidden">
                            {asset.assetType === "image" ? (
                              <img
                                src={asset.previewUrl}
                                alt="Asset"
                                className="h-9 w-9 shrink-0 rounded object-cover"
                              />
                            ) : (
                              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded bg-stone-200 font-bold">
                                MP3
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-mono text-[11px] text-stone-700">
                                {asset.mimeType} •{" "}
                                {Math.round(asset.sizeBytes / 1024)} KB
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAsset(asset)}
                            className="shrink-0 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Hapus R2
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB: Love Story */}
            {activeTab === "stories" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-stone-900">
                      Love Story ({data.stories.length}/10)
                    </h2>
                    <p className="text-xs text-stone-500">
                      Ceritakan momen berkesan perjalanan cinta Anda.
                    </p>
                  </div>
                  {data.stories.length < 10 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateData((prev) => ({
                          ...prev,
                          stories: [
                            ...prev.stories,
                            {
                              year: "2026",
                              title: "Momen Spesial",
                              description: "Cerita singkat momen berkesan kami.",
                            },
                          ],
                        }))
                      }
                      className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      + Tambah Cerita
                    </button>
                  )}
                </div>

                {data.stories.map((st, idx) => (
                  <div
                    key={idx}
                    className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
                        Babak #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateData((prev) => ({
                            ...prev,
                            stories: prev.stories.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-xs font-medium text-rose-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-stone-700">
                          Tahun / Waktu
                        </label>
                        <input
                          type="text"
                          maxLength={20}
                          value={st.year}
                          onChange={(e) =>
                            updateStory(idx, { year: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-stone-700">
                          Judul Babak
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={st.title}
                          onChange={(e) =>
                            updateStory(idx, { title: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700">
                        Deskripsi
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={st.description}
                        onChange={(e) =>
                          updateStory(idx, { description: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="flex items-center gap-3">
                      {st.photoUrl && (
                        <img
                          src={resolveEditorImageSrc(st.photoUrl) ?? ""}
                          alt={st.title}
                          className="h-12 w-16 rounded border border-stone-300 object-cover"
                        />
                      )}
                      <label className="cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100">
                        {uploadingKey === `story-${idx}`
                          ? "Mengunggah..."
                          : "Upload Foto Cerita"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          disabled={uploadingKey !== null}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            const asset = await uploadImageFile(
                              file,
                              `story-${idx}`,
                            );
                            if (asset) {
                              updateStory(idx, { photoUrl: asset.url });
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* TAB: Gifts */}
            {activeTab === "gifts" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-stone-900">
                    Amplop Digital &amp; Alamat Kado
                  </h2>
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-700">
                    <input
                      type="checkbox"
                      checked={data.gifts.enabled}
                      onChange={(e) =>
                        updateData((prev) => ({
                          ...prev,
                          gifts: { ...prev.gifts, enabled: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 rounded border-stone-300"
                    />
                    Tampilkan Bagian Tanda Kasih
                  </label>
                </div>

                {data.gifts.accounts.map((acc, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-3"
                  >
                    <div>
                      <label className="block text-xs font-medium text-stone-700">
                        Bank / E-Wallet
                      </label>
                      <select
                        value={
                          BANK_OPTIONS.includes(acc.bankOrWallet.toUpperCase())
                            ? acc.bankOrWallet.toUpperCase()
                            : "BCA"
                        }
                        onChange={(e) =>
                          updateGiftAccount(idx, {
                            bankOrWallet: e.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                      >
                        {BANK_OPTIONS.map((bank) => (
                          <option key={bank} value={bank}>
                            {bank}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-700">
                        Nomor Rekening / HP
                      </label>
                      <input
                        type="text"
                        maxLength={50}
                        value={acc.accountNumber}
                        onChange={(e) =>
                          updateGiftAccount(idx, {
                            accountNumber: e.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-700">
                        Atas Nama
                      </label>
                      <div className="mt-1 flex gap-2">
                        <input
                          type="text"
                          maxLength={100}
                          value={acc.accountHolder}
                          onChange={(e) =>
                            updateGiftAccount(idx, {
                              accountHolder: e.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateData((prev) => ({
                              ...prev,
                              gifts: {
                                ...prev.gifts,
                                accounts: prev.gifts.accounts.filter(
                                  (_, i) => i !== idx,
                                ),
                              },
                            }))
                          }
                          className="shrink-0 rounded-lg border border-rose-200 px-2.5 text-xs text-rose-600 hover:bg-rose-50"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {data.gifts.accounts.length < 5 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateData((prev) => ({
                        ...prev,
                        gifts: {
                          ...prev.gifts,
                          accounts: [
                            ...prev.gifts.accounts,
                            {
                              bankOrWallet: "BCA",
                              accountNumber: "",
                              accountHolder: prev.couple.bride.fullName,
                            },
                          ],
                        },
                      }))
                    }
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    + Tambah Rekening / E-Wallet
                  </button>
                )}

                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Alamat Pengiriman Kado Fisik (opsional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={data.gifts.shippingAddress ?? ""}
                    onChange={(e) =>
                      updateData((prev) => ({
                        ...prev,
                        gifts: {
                          ...prev.gifts,
                          shippingAddress: e.target.value,
                        },
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            {/* TAB: Settings */}
            {activeTab === "settings" && (
              <div className="space-y-4">
                <h2 className="text-base font-bold text-stone-900">
                  Pengaturan RSVP, Ucapan &amp; WhatsApp
                </h2>

                <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <label className="flex items-center gap-2 text-sm font-medium text-stone-800">
                    <input
                      type="checkbox"
                      checked={data.settings.rsvpEnabled}
                      onChange={(e) =>
                        updateData((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            rsvpEnabled: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 rounded border-stone-300"
                    />
                    Aktifkan Form Konfirmasi Kehadiran (RSVP)
                  </label>

                  <label className="flex items-center gap-2 text-sm font-medium text-stone-800">
                    <input
                      type="checkbox"
                      checked={data.settings.showWishes}
                      onChange={(e) =>
                        updateData((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            showWishes: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 rounded border-stone-300"
                    />
                    Tampilkan Daftar Ucapan &amp; Doa di Undangan
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Template Pesan Share WhatsApp
                  </label>
                  <textarea
                    rows={5}
                    maxLength={1000}
                    value={data.settings.whatsappMessageTemplate}
                    onChange={(e) =>
                      updateData((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          whatsappMessageTemplate: e.target.value,
                        },
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                  <p className="mt-1 text-xs text-stone-500">
                    Gunakan placeholder <code>{"{guestName}"}</code> untuk nama
                    tamu dan <code>{"{link}"}</code> untuk link undangan
                    personal.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Real-time Live Preview */}
        <div
          className={`lg:col-span-5 ${
            mobilePane === "editor" ? "hidden lg:block" : ""
          }`}
        >
          <div className="sticky top-20 overflow-hidden rounded-2xl border border-[#E6DDD0] bg-white">
            <div className="flex items-center justify-between border-b border-[#E6DDD0] px-4 py-3.5">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7B42]">
                  Live Preview
                </span>
                {invitation.status === "draft" && (
                  <span className="rounded-full border border-[#E6DDD0] bg-[#F3EDE2] px-2.5 py-0.5 text-[10px] font-semibold text-[#9E7B42]">
                    Watermark Draft
                  </span>
                )}
                {previewLoading && (
                  <span className="text-[11px] text-[#6B6257]">
                    Memperbarui...
                  </span>
                )}
              </div>
              <div className="flex rounded-full border border-[#E6DDD0] bg-[#FAF7F2] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setPreviewViewport("mobile")}
                  className={`rounded-full px-3 py-1 transition ${
                    previewViewport === "mobile"
                      ? "bg-[#1A1816] text-[#FAF7F2]"
                      : "text-[#6B6257] hover:text-[#1A1816]"
                  }`}
                >
                  Mobile
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport("desktop")}
                  className={`rounded-full px-3 py-1 transition ${
                    previewViewport === "desktop"
                      ? "bg-[#1A1816] text-[#FAF7F2]"
                      : "text-[#6B6257] hover:text-[#1A1816]"
                  }`}
                >
                  Desktop
                </button>
              </div>
            </div>

            <div className="flex justify-center bg-[#F3EDE2]/70 p-2.5 sm:p-4">
              {previewViewport === "mobile" ? (
                <div className="w-full max-w-[375px] rounded-[2.2rem] border-[7px] border-[#1A1816] bg-[#1A1816] p-1.5 shadow-[0_24px_50px_-24px_rgba(26,24,22,0.38)] sm:rounded-[2.6rem] sm:p-2">
                  <div className="mb-2 flex items-center justify-center">
                    <div className="h-1.5 w-16 rounded-full bg-[#322E2A]" />
                  </div>
                  <div className="h-[72vh] max-h-[680px] min-h-[540px] w-full overflow-hidden rounded-[1.8rem] bg-white sm:h-[640px] sm:rounded-[2rem]">
                    <iframe
                      title="Live Preview Undangan"
                      srcDoc={previewHtml || undefined}
                      src={
                        previewHtml
                          ? undefined
                          : `/dashboard/invitations/${invitation.id}/preview`
                      }
                      sandbox="allow-scripts allow-same-origin"
                      className="h-full w-full border-0"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-center">
                    <div className="h-1 w-24 rounded-full bg-[#322E2A]" />
                  </div>
                </div>
              ) : (
                <div className="h-[680px] w-full overflow-hidden rounded-xl border border-[#E6DDD0] bg-white transition-all">
                  <iframe
                    title="Live Preview Undangan"
                    srcDoc={previewHtml || undefined}
                    src={
                      previewHtml
                        ? undefined
                        : `/dashboard/invitations/${invitation.id}/preview`
                    }
                    sandbox="allow-scripts allow-same-origin"
                    className="h-full w-full border-0"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {showCheckoutModal && plans.length > 0 && (
        <CheckoutModal
          invitation={invitation}
          plans={plans}
          onClose={() => setShowCheckoutModal(false)}
        />
      )}
    </div>
  );
}

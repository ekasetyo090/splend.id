import { useEffect, useRef, useState } from "react";
import {
  InvitationDataSchema,
  THEME_PRESET_IDS,
  type EventItemData,
  type GiftAccountData,
  type InvitationData,
  type NavThumbsData,
  type PersonData,
  type StoryItemData,
  type ThemePresetId,
} from "@/core/schemas/invitation";
import { validateSlug } from "@/core/security/slug";
import type {
  InvitationDto,
  MediaAssetDto,
  PlanLimits,
} from "@/services/dashboard/invitations.service";
import type { PlanDto } from "@/services/payment/payment.service";
import type { PaymentMethodInfo } from "@/services/payment/types";
import type { TemplateMetadata } from "@/templates/registry";
import StatusToast from "../ui/StatusToast";
import CheckoutModal from "./CheckoutModal";
import { compressImageToWebP } from "./image-compress";

interface InvitationEditorProps {
  initialInvitation: InvitationDto;
  initialMediaAssets: MediaAssetDto[];
  limits: PlanLimits;
  templates: TemplateMetadata[];
  plans?: PlanDto[];
  creditBalance?: number;
  availablePaymentMethods?: readonly PaymentMethodInfo[];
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

const COVER_DEFAULT_TABS: ReadonlySet<EditorTab> = new Set([
  "template",
  "meta",
]);

const PREVIEW_SECTION_MAP: Record<EditorTab, string[]> = {
  template: ["profile-bio-section", "hero-post"],
  meta: ["quote-section", "hero-post"],
  couple: ["couple-section"],
  events: ["event-section", "events-section"],
  gallery: ["gallery-section"],
  stories: ["story-section"],
  gifts: ["gift-section"],
  settings: ["rsvp-section"],
};

const FIELD_LABELS: Record<string, string> = {
  "meta.title": "Judul Undangan",
  "meta.openingQuote": "Kutipan Pembuka",
  "meta.coverImageUrl": "URL Foto Cover",
  "meta.musicUrl": "URL Musik Latar",
  "meta.navThumbs.saveDate": "Background Navigasi Save Date",
  "meta.navThumbs.couple": "Background Navigasi Mempelai",
  "meta.navThumbs.story": "Background Navigasi Kisah",
  "meta.navThumbs.events": "Background Navigasi Acara",
  "meta.navThumbs.gallery": "Background Navigasi Galeri",
  "meta.navThumbs.rsvp": "Background Navigasi RSVP",
  "meta.navThumbs": "Background Ikon Navigasi",
  "couple.bride.fullName": "Nama Lengkap Mempelai Wanita",
  "couple.bride.nickName": "Nama Panggilan Mempelai Wanita",
  "couple.bride.instagram": "Instagram Mempelai Wanita",
  "couple.bride.threads": "Threads Mempelai Wanita",
  "couple.bride.twitter": "X (Twitter) Mempelai Wanita",
  "couple.bride.tiktok": "TikTok Mempelai Wanita",
  "couple.bride.facebook": "Facebook Mempelai Wanita",
  "couple.groom.fullName": "Nama Lengkap Mempelai Pria",
  "couple.groom.nickName": "Nama Panggilan Mempelai Pria",
  "couple.groom.instagram": "Instagram Mempelai Pria",
  "couple.groom.threads": "Threads Mempelai Pria",
  "couple.groom.twitter": "X (Twitter) Mempelai Pria",
  "couple.groom.tiktok": "TikTok Mempelai Pria",
  "couple.groom.facebook": "Facebook Mempelai Pria",
  "gifts.shippingAddress": "Alamat Kado",
  "gifts.qrisImageUrl": "URL Gambar QRIS",
  "gifts.qrisCaption": "Nama/Keterangan QRIS",
  events: "Acara",
  stories: "Love Story",
  "gifts.accounts": "Rekening Amplop",
};

const SOCIAL_FIELDS: ReadonlyArray<{
  key: "instagram" | "threads" | "twitter" | "tiktok" | "facebook";
  label: string;
  placeholder: string;
}> = [
  {
    key: "instagram",
    label: "Instagram",
    placeholder: "@username atau https://instagram.com/...",
  },
  {
    key: "threads",
    label: "Threads",
    placeholder: "@username atau https://threads.net/@...",
  },
  {
    key: "twitter",
    label: "X (Twitter)",
    placeholder: "@username atau https://x.com/...",
  },
  {
    key: "tiktok",
    label: "TikTok",
    placeholder: "@username atau https://tiktok.com/@...",
  },
  {
    key: "facebook",
    label: "Facebook",
    placeholder: "username atau https://facebook.com/...",
  },
];

type NavThumbSlot = keyof NavThumbsData;

const NAV_THUMB_SLOTS: ReadonlyArray<{ key: NavThumbSlot; label: string }> = [
  { key: "saveDate", label: "Save Date" },
  { key: "couple", label: "Mempelai" },
  { key: "story", label: "Kisah" },
  { key: "events", label: "Acara" },
  { key: "gallery", label: "Galeri" },
  { key: "rsvp", label: "RSVP" },
];

function formatValidationIssue(issue?: {
  path: PropertyKey[];
  message: string;
}): string {
  if (!issue) return "Periksa kembali isian Anda.";
  const pathStr = issue.path.map((p) => String(p)).join(".");
  const matchedKey = Object.keys(FIELD_LABELS).find(
    (key) => pathStr === key || pathStr.startsWith(`${key}.`),
  );
  const label = matchedKey ? FIELD_LABELS[matchedKey] : pathStr || "form";
  return `${label}: ${issue.message}`;
}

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
];

function cleanNavThumbs(
  navThumbs: NavThumbsData | undefined,
  cleanOpt: (val: string | undefined) => string | undefined,
): NavThumbsData | undefined {
  if (!navThumbs) return undefined;
  const cleaned: NavThumbsData = {};
  let hasAny = false;
  for (const { key } of NAV_THUMB_SLOTS) {
    const val = cleanOpt(navThumbs[key]);
    if (val !== undefined) {
      cleaned[key] = val;
      hasAny = true;
    }
  }
  return hasAny ? cleaned : undefined;
}

function clearDeletedNavThumbUrl(
  navThumbs: NavThumbsData | undefined,
  deletedUrl: string,
): NavThumbsData | undefined {
  if (!navThumbs) return undefined;
  const next: NavThumbsData = {};
  let hasAny = false;
  for (const { key } of NAV_THUMB_SLOTS) {
    const val = navThumbs[key];
    if (val && val !== deletedUrl) {
      next[key] = val;
      hasAny = true;
    }
  }
  return hasAny ? next : undefined;
}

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
      navThumbs: cleanNavThumbs(data.meta.navThumbs, cleanOpt),
    },
    couple: {
      groom: {
        ...data.couple.groom,
        fullName: data.couple.groom.fullName.trim(),
        nickName: data.couple.groom.nickName.trim(),
        parentsInfo: data.couple.groom.parentsInfo.trim(),
        instagram: cleanOpt(data.couple.groom.instagram),
        threads: cleanOpt(data.couple.groom.threads),
        twitter: cleanOpt(data.couple.groom.twitter),
        tiktok: cleanOpt(data.couple.groom.tiktok),
        facebook: cleanOpt(data.couple.groom.facebook),
        photoUrl: cleanOpt(data.couple.groom.photoUrl),
      },
      bride: {
        ...data.couple.bride,
        fullName: data.couple.bride.fullName.trim(),
        nickName: data.couple.bride.nickName.trim(),
        parentsInfo: data.couple.bride.parentsInfo.trim(),
        instagram: cleanOpt(data.couple.bride.instagram),
        threads: cleanOpt(data.couple.bride.threads),
        twitter: cleanOpt(data.couple.bride.twitter),
        tiktok: cleanOpt(data.couple.bride.tiktok),
        facebook: cleanOpt(data.couple.bride.facebook),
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
      qrisImageUrl: cleanOpt(data.gifts.qrisImageUrl),
      qrisCaption: cleanOpt(data.gifts.qrisCaption),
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
  creditBalance: initialCreditBalance = 0,
  availablePaymentMethods,
}: InvitationEditorProps) {
  const [invitation, setInvitation] = useState<InvitationDto>(initialInvitation);
  const [creditBalance, setCreditBalance] = useState<number>(
    initialCreditBalance,
  );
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
  const [previewMode, setPreviewMode] = useState<"cover" | "content">("cover");
  const [manualContentOnCoverTab, setManualContentOnCoverTab] =
    useState<boolean>(false);
  const [previewHtml, setPreviewHtml] = useState<string>("");
  const [previewLoading, setPreviewLoading] = useState<boolean>(true);
  const [previewValidationError, setPreviewValidationError] = useState<
    string | null
  >(null);

  const [saving, setSaving] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [autoSaveError, setAutoSaveError] = useState<string | null>(null);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const previewAbortRef = useRef<AbortController | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const previewModeRef = useRef<"cover" | "content">("cover");
  const activeTabRef = useRef<EditorTab>("template");
  const previewHtmlRef = useRef<string>("");
  const lastPreviewTemplateRef = useRef<string>(initialInvitation.templateId);
  const pendingScrollRef = useRef<
    { type: "restore"; top: number } | { type: "section"; tab: EditorTab } | null
  >(null);
  const revisionRef = useRef<number>(0);
  const dirtyRef = useRef<boolean>(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const inFlightSaveRef = useRef<Promise<boolean> | null>(null);

  const imageAssets = mediaAssets.filter((a) => a.assetType === "image");

  function updateData(updater: (prev: InvitationData) => InvitationData) {
    revisionRef.current += 1;
    dirtyRef.current = true;
    setData((prev) => updater(prev));
    setDirty(true);
    setAutoSaveStatus("idle");
    setAutoSaveError(null);
  }

  function findSectionElement(
    doc: Document,
    tab: EditorTab,
  ): HTMLElement | null {
    const candidates = PREVIEW_SECTION_MAP[tab] ?? [];
    for (const id of candidates) {
      const el = doc.getElementById(id);
      if (el) return el;
    }
    if (tab === "meta") {
      const quoteWrap = doc.querySelector(".quote-card-wrap");
      if (quoteWrap instanceof HTMLElement) return quoteWrap;
    }
    return null;
  }

  function syncIframeModeAndScroll(
    mode: "cover" | "content",
    scrollAction:
      | { type: "restore"; top: number }
      | { type: "section"; tab: EditorTab }
      | null,
    behavior: ScrollBehavior = "auto",
  ) {
    const iframe = iframeRef.current;
    const win = iframe?.contentWindow;
    const doc = iframe?.contentDocument;
    if (!win || !doc) return;

    const coverOverlay = doc.getElementById("cover-overlay");
    const mainApp = doc.getElementById("main-app");
    if (coverOverlay && mainApp) {
      if (mode === "content") {
        coverOverlay.classList.add("hidden");
        mainApp.classList.remove("hidden");
        if (mainApp.hasAttribute("data-reveal-scroll")) {
          doc
            .querySelectorAll(
              ".scrapbook-intro, .chapters-bar, .scrapbook-card, .scrapbook-footer",
            )
            .forEach((el) => el.classList.add("is-visible"));
        }
      } else {
        coverOverlay.classList.remove("hidden");
        coverOverlay.classList.remove("closing");
        mainApp.classList.add("hidden");
      }
    }

    if (mode === "cover") {
      win.scrollTo({ top: 0, behavior: "auto" });
      return;
    }

    if (!scrollAction) return;
    if (scrollAction.type === "restore") {
      win.scrollTo({ top: Math.max(0, scrollAction.top), behavior: "auto" });
    } else if (scrollAction.type === "section") {
      const target = findSectionElement(doc, scrollAction.tab);
      if (target) {
        const top = target.getBoundingClientRect().top + win.scrollY - 64;
        win.scrollTo({ top: Math.max(0, top), behavior });
      }
    }
  }

  function handlePreviewIframeLoad() {
    const action = pendingScrollRef.current;
    pendingScrollRef.current = null;
    syncIframeModeAndScroll(
      previewModeRef.current,
      action ??
        (previewModeRef.current === "content"
          ? { type: "section", tab: activeTabRef.current }
          : null),
      "auto",
    );
  }

  function handleTabChange(nextTab: EditorTab) {
    setActiveTab(nextTab);
    activeTabRef.current = nextTab;

    if (COVER_DEFAULT_TABS.has(nextTab)) {
      const targetMode = manualContentOnCoverTab ? "content" : "cover";
      setPreviewMode(targetMode);
      previewModeRef.current = targetMode;
      syncIframeModeAndScroll(
        targetMode,
        targetMode === "content" ? { type: "section", tab: nextTab } : null,
        "smooth",
      );
    } else {
      setManualContentOnCoverTab(false);
      setPreviewMode("content");
      previewModeRef.current = "content";
      syncIframeModeAndScroll(
        "content",
        { type: "section", tab: nextTab },
        "smooth",
      );
    }
  }

  function handleManualPreviewMode(nextMode: "cover" | "content") {
    setPreviewMode(nextMode);
    previewModeRef.current = nextMode;
    if (COVER_DEFAULT_TABS.has(activeTabRef.current)) {
      setManualContentOnCoverTab(nextMode === "content");
    }
    syncIframeModeAndScroll(
      nextMode,
      nextMode === "content"
        ? { type: "section", tab: activeTabRef.current }
        : null,
      "smooth",
    );
  }

  // Real-time debounced Live Preview via SSR endpoint
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      previewAbortRef.current?.abort();
      const cleaned = stripEmptyOptionalStrings(data);
      const parsed = InvitationDataSchema.safeParse(cleaned);

      if (!parsed.success) {
        setPreviewValidationError(
          formatValidationIssue(parsed.error.issues[0]),
        );
        setPreviewLoading(false);
        return;
      }

      setPreviewValidationError(null);
      const controller = new AbortController();
      previewAbortRef.current = controller;
      setPreviewLoading(true);

      const templateChanged = lastPreviewTemplateRef.current !== templateId;
      const openContent = previewModeRef.current === "content";
      const currentTab = activeTabRef.current;
      const focusSectionId = templateChanged
        ? (PREVIEW_SECTION_MAP[currentTab]?.[0] ?? undefined)
        : undefined;

      try {
        const res = await fetch(
          `/dashboard/invitations/${invitation.id}/preview`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              templateId,
              data: parsed.data,
              openContent,
              focusSection: focusSectionId,
              embedMode: true,
            }),
            signal: controller.signal,
          },
        );
        if (res.ok) {
          const html = await res.text();
          lastPreviewTemplateRef.current = templateId;
          if (html !== previewHtmlRef.current) {
            if (!templateChanged && previewModeRef.current === "content") {
              const win = iframeRef.current?.contentWindow;
              const doc = iframeRef.current?.contentDocument;
              const savedTop =
                win?.scrollY ??
                doc?.documentElement?.scrollTop ??
                doc?.body?.scrollTop ??
                0;
              pendingScrollRef.current =
                savedTop > 0
                  ? { type: "restore", top: savedTop }
                  : { type: "section", tab: activeTabRef.current };
            } else if (templateChanged && previewModeRef.current === "content") {
              pendingScrollRef.current = {
                type: "section",
                tab: activeTabRef.current,
              };
            } else {
              pendingScrollRef.current = null;
            }
            previewHtmlRef.current = html;
            setPreviewHtml(html);
          }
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

  // Warn before closing tab when there are unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  // Debounced background auto-save (~1.6s after typing stops)
  useEffect(() => {
    if (!dirty) return;

    const slugCheck = validateSlug(slug.trim());
    if (!slugCheck.valid) return;

    const cleaned = stripEmptyOptionalStrings(data);
    const parsed = InvitationDataSchema.safeParse(cleaned);
    if (!parsed.success) return;

    const timer = window.setTimeout(() => {
      void saveChanges({ autoSave: true });
    }, 1600);
    autoSaveTimerRef.current = timer;

    return () => {
      window.clearTimeout(timer);
      if (autoSaveTimerRef.current === timer) {
        autoSaveTimerRef.current = null;
      }
    };
  }, [dirty, templateId, slug, data]);

  async function saveChanges(overrides?: {
    templateId?: string;
    data?: InvitationData;
    autoSave?: boolean;
  }): Promise<boolean> {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    if (inFlightSaveRef.current) {
      await inFlightSaveRef.current;
    }

    const isAutoSave = overrides?.autoSave === true;
    const nextTemplateId = overrides?.templateId ?? templateId;
    const trimmedSlug = slug.trim();

    const slugCheck = validateSlug(trimmedSlug);
    if (!slugCheck.valid) {
      if (!isAutoSave) {
        setStatusMessage({
          type: "error",
          text: `Validasi gagal (slug): ${slugCheck.reason}`,
        });
      }
      return false;
    }

    const cleanedData = stripEmptyOptionalStrings(overrides?.data ?? data);
    const validation = InvitationDataSchema.safeParse(cleanedData);

    if (!validation.success) {
      if (!isAutoSave) {
        setStatusMessage({
          type: "error",
          text: `Validasi gagal (${formatValidationIssue(validation.error.issues[0])})`,
        });
      }
      return false;
    }

    if (!isAutoSave) {
      setStatusMessage(null);
      setSaving(true);
    } else {
      setAutoSaveStatus("saving");
      setAutoSaveError(null);
    }

    const saveRev = revisionRef.current;
    const run = (async (): Promise<boolean> => {
      try {
        const res = await fetch(`/api/dashboard/invitations/${invitation.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            templateId: nextTemplateId,
            slug: trimmedSlug,
            data: validation.data,
          }),
        });
        const body = (await res.json()) as {
          ok: boolean;
          data?: { invitation: InvitationDto };
          error?: { message: string };
        };

        if (!res.ok || !body.ok || !body.data) {
          const errText = body.error?.message ?? "Gagal menyimpan perubahan.";
          if (isAutoSave) {
            setAutoSaveStatus("error");
            setAutoSaveError(errText);
          } else {
            setStatusMessage({ type: "error", text: errText });
          }
          return false;
        }

        setInvitation(body.data.invitation);
        if (revisionRef.current === saveRev) {
          if (!isAutoSave) {
            setData(body.data.invitation.data);
            setTemplateId(body.data.invitation.templateId);
            setSlug(body.data.invitation.slug);
          }
          dirtyRef.current = false;
          setDirty(false);
          setAutoSaveStatus("saved");
          setAutoSaveError(null);
        }

        if (!isAutoSave) {
          setStatusMessage({
            type: "success",
            text: "Perubahan undangan berhasil disimpan.",
          });
        }
        return true;
      } catch {
        const errText = "Terjadi kesalahan jaringan saat menyimpan.";
        if (isAutoSave) {
          setAutoSaveStatus("error");
          setAutoSaveError(errText);
        } else {
          setStatusMessage({ type: "error", text: errText });
        }
        return false;
      } finally {
        if (!isAutoSave) {
          setSaving(false);
        }
        inFlightSaveRef.current = null;
      }
    })();

    inFlightSaveRef.current = run;
    return run;
  }

  async function ensureSavedBeforeAction(): Promise<boolean> {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (inFlightSaveRef.current) {
      const inFlightOk = await inFlightSaveRef.current;
      if (!dirtyRef.current) {
        return inFlightOk;
      }
    }
    if (!dirtyRef.current) {
      return true;
    }
    return await saveChanges();
  }

  async function handleOpenCheckout() {
    const ok = await ensureSavedBeforeAction();
    if (ok) {
      setShowCheckoutModal(true);
    }
  }

  async function handleOpenFullPreview() {
    const ok = await ensureSavedBeforeAction();
    if (!ok) return;
    window.open(
      `/dashboard/invitations/${invitation.id}/preview`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  async function handleOneClickTemplateSwitch(nextTplId: string) {
    revisionRef.current += 1;
    dirtyRef.current = true;
    setTemplateId(nextTplId);
    setDirty(true);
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
          text: body.error?.message ?? "Gagal mengunggah foto.",
        });
        return null;
      }

      const uploaded = body.data.asset;
      setMediaAssets((prev) => [uploaded, ...prev]);
      setStatusMessage({
        type: "success",
        text: `Foto berhasil dioptimalkan (${Math.round(uploaded.sizeBytes / 1024)} KB) dan diunggah.`,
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
          text: body.error?.message ?? "Gagal menghapus file.",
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
          navThumbs: clearDeletedNavThumbUrl(prev.meta.navThumbs, asset.url),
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
        gifts: {
          ...prev.gifts,
          qrisImageUrl:
            prev.gifts.qrisImageUrl === asset.url
              ? undefined
              : prev.gifts.qrisImageUrl,
        },
      }));
      setStatusMessage({
        type: "success",
        text: "File media berhasil dihapus.",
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

  function updateNavThumb(slot: NavThumbSlot, url: string | undefined) {
    updateData((prev) => {
      const nextNav: NavThumbsData = {
        ...(prev.meta.navThumbs ?? {}),
      };
      if (url) {
        nextNav[slot] = url;
      } else {
        delete nextNav[slot];
      }
      const hasAny = NAV_THUMB_SLOTS.some(
        ({ key }) => nextNav[key] !== undefined,
      );
      return {
        ...prev,
        meta: {
          ...prev.meta,
          navThumbs: hasAny ? nextNav : undefined,
        },
      };
    });
  }

  function getAssetSelectLabel(asset: MediaAssetDto, idx: number): string {
    const sizeKb = Math.round(asset.sizeBytes / 1024);
    if (data.meta.coverImageUrl === asset.url) {
      return `Foto Cover (${sizeKb} KB)`;
    }
    if (data.couple.bride.photoUrl === asset.url) {
      return `Foto Mempelai Wanita (${sizeKb} KB)`;
    }
    if (data.couple.groom.photoUrl === asset.url) {
      return `Foto Mempelai Pria (${sizeKb} KB)`;
    }
    if (data.gifts.qrisImageUrl === asset.url) {
      return `Gambar QRIS (${sizeKb} KB)`;
    }
    const galleryIdx = data.gallery.indexOf(asset.url);
    if (galleryIdx !== -1) {
      return `Foto Galeri #${galleryIdx + 1} (${sizeKb} KB)`;
    }
    return `Foto Terunggah #${idx + 1} (${sizeKb} KB)`;
  }

  const previewIframe = (
    <iframe
      ref={iframeRef}
      title="Live Preview Undangan"
      onLoad={handlePreviewIframeLoad}
      srcDoc={previewHtml || undefined}
      src={
        previewHtml
          ? undefined
          : `/dashboard/invitations/${invitation.id}/preview?embed=1`
      }
      sandbox="allow-scripts allow-same-origin"
      className="h-full w-full border-0"
    />
  );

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
              {autoSaveStatus === "saving" ? (
                <span className="text-xs font-medium text-[#9E7B42]">
                  &bull; Menyimpan otomatis...
                </span>
              ) : dirty ? (
                <span className="text-xs font-medium text-[#9E7B42]">
                  &bull; Belum disimpan
                </span>
              ) : autoSaveStatus === "saved" ? (
                <span className="text-xs font-medium text-emerald-700">
                  &bull; Tersimpan
                </span>
              ) : null}
              {autoSaveStatus === "error" && autoSaveError && (
                <span
                  className="text-xs font-medium text-rose-600"
                  title={autoSaveError}
                >
                  &bull; {autoSaveError}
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
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleOpenFullPreview()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 text-center text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B] disabled:opacity-50"
          >
            Preview Penuh ↗
          </button>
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
              disabled={saving}
              onClick={() => void handleOpenCheckout()}
              className="col-span-2 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#B5935B] bg-[#B5935B] px-4 text-xs font-semibold text-white transition hover:bg-[#9E7B42] disabled:opacity-50 sm:col-span-1"
            >
              {invitation.status === "draft"
                ? "Aktifkan & Bayar"
                : "Perpanjang Paket"}
            </button>
          )}
        </div>
      </div>

      <StatusToast
        variant={statusMessage?.type ?? "info"}
        message={statusMessage?.text ?? null}
        onClose={() => setStatusMessage(null)}
      />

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
                onClick={() => handleTabChange(tab.id)}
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
                      revisionRef.current += 1;
                      dirtyRef.current = true;
                      setSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9-]+/g, "-"),
                      );
                      setDirty(true);
                      setAutoSaveStatus("idle");
                      setAutoSaveError(null);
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
                  <p className="mt-1 text-xs text-stone-500">
                    Teks ini digunakan untuk judul tab browser &amp; preview link
                    saat dibagikan di <strong>WhatsApp (OpenGraph)</strong>.
                    Nama pasangan di layar Cover diatur di tab{" "}
                    <strong>Mempelai</strong>, dan tanggal di Cover diambil dari{" "}
                    <strong>Acara #1</strong>.
                  </p>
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
                  <p className="mt-1 text-xs text-stone-500">
                    Kutipan tampil di halaman <strong>isi undangan</strong>{" "}
                    (setelah layar Cover dibuka).
                  </p>
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <label className="block text-xs font-semibold text-stone-700">
                    Foto Cover Utama (Otomatis dioptimalkan)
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
                        ? "Mengoptimalkan & Mengunggah..."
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

                      <div>
                        <label className="block text-xs font-medium text-stone-700">
                          Foto Profil (Otomatis dioptimalkan)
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

                      <div className="space-y-2 border-t border-stone-200 pt-3">
                        <p className="text-xs font-semibold text-stone-700">
                          Media Sosial (opsional)
                        </p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {SOCIAL_FIELDS.map((field) => (
                            <div key={field.key}>
                              <label className="block text-xs font-medium text-stone-700">
                                {field.label}
                              </label>
                              <input
                                type="text"
                                maxLength={120}
                                placeholder={field.placeholder}
                                value={person[field.key] ?? ""}
                                onChange={(e) =>
                                  updatePerson(role, {
                                    [field.key]: e.target.value,
                                  })
                                }
                                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                              />
                            </div>
                          ))}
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

            {/* TAB: Gallery & Media */}
            {activeTab === "gallery" && (
              <div className="space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-stone-900">
                      Galeri Foto ({data.gallery.length}/{limits.maxPhotos})
                    </h2>
                    <p className="text-xs text-stone-500">
                      Foto dioptimalkan otomatis di browser sebelum diunggah.
                      Kuota foto terpakai: {imageAssets.length}/{limits.maxPhotos}.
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

                <div className="space-y-3 border-t border-stone-200 pt-4">
                  <div>
                    <h3 className="text-sm font-bold text-stone-900">
                      Background Ikon Navigasi (Opsional)
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Atur gambar background untuk 6 ikon navigasi/chapter.
                      Fitur ini digunakan oleh template{" "}
                      <strong>The Lookbook</strong> &amp;{" "}
                      <strong>Instawedding</strong> (serta template berbilah
                      chapter lainnya). Kosongkan untuk memakai gambar otomatis.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {NAV_THUMB_SLOTS.map((slot) => {
                      const currentUrl = data.meta.navThumbs?.[slot.key];
                      const activePreviewSrc = currentUrl
                        ? (resolveEditorImageSrc(currentUrl) ?? currentUrl)
                        : null;
                      const slotUploadKey = `nav-${slot.key}`;
                      const quotaFull = imageAssets.length >= limits.maxPhotos;
                      const isUploadingThis = uploadingKey === slotUploadKey;

                      return (
                        <div
                          key={slot.key}
                          data-nav-thumb-slot={slot.key}
                          className="flex flex-col overflow-hidden rounded-xl border border-stone-200 bg-stone-50"
                        >
                          <div className="relative aspect-square w-full overflow-hidden bg-stone-100">
                            {activePreviewSrc ? (
                              <img
                                src={activePreviewSrc}
                                alt={`Background ${slot.label}`}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center">
                                <span className="rounded-full border border-stone-300 bg-white px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                                  Otomatis
                                </span>
                                <span className="text-[11px] text-stone-400">
                                  Default template
                                </span>
                              </div>
                            )}
                            <span className="absolute top-2 left-2 rounded-md bg-stone-900/75 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                              {slot.label}
                            </span>
                          </div>

                          <div className="flex flex-1 flex-col gap-1.5 bg-white p-2.5">
                            <label
                              className={`inline-flex min-h-[34px] items-center justify-center rounded-lg px-2.5 py-1.5 text-center text-[11px] font-semibold text-white transition ${
                                uploadingKey !== null || quotaFull
                                  ? "cursor-not-allowed bg-stone-400"
                                  : "cursor-pointer bg-stone-900 hover:bg-stone-800"
                              }`}
                              title={
                                quotaFull
                                  ? `Kuota foto penuh (${imageAssets.length}/${limits.maxPhotos})`
                                  : `Upload foto untuk ${slot.label}`
                              }
                            >
                              {isUploadingThis
                                ? "Mengunggah..."
                                : "Upload Foto"}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                disabled={uploadingKey !== null || quotaFull}
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  if (!file) return;
                                  const asset = await uploadImageFile(
                                    file,
                                    slotUploadKey,
                                  );
                                  if (asset) {
                                    updateNavThumb(slot.key, asset.url);
                                  }
                                }}
                              />
                            </label>

                            <select
                              aria-label={`Pilih dari Foto Terunggah untuk ${slot.label}`}
                              disabled={imageAssets.length === 0}
                              value={
                                currentUrl &&
                                imageAssets.some((a) => a.url === currentUrl)
                                  ? currentUrl
                                  : ""
                              }
                              onChange={(e) =>
                                updateNavThumb(
                                  slot.key,
                                  e.target.value || undefined,
                                )
                              }
                              className="min-h-[34px] w-full rounded-lg border border-stone-300 bg-white px-2 text-[11px] text-stone-700 disabled:bg-stone-100 disabled:text-stone-400"
                            >
                              <option value="">
                                {imageAssets.length === 0
                                  ? "Belum ada foto terunggah"
                                  : "Pilih dari Foto Terunggah"}
                              </option>
                              {imageAssets.map((asset, idx) => (
                                <option key={asset.id} value={asset.url}>
                                  {getAssetSelectLabel(asset, idx)}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              disabled={!currentUrl}
                              onClick={() =>
                                updateNavThumb(slot.key, undefined)
                              }
                              className="min-h-[32px] rounded-lg border border-stone-300 px-2 py-1 text-[11px] font-medium text-stone-600 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Reset Otomatis
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {mediaAssets.length > 0 && (
                  <div className="border-t border-stone-200 pt-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                      File Media Tersimpan ({mediaAssets.length})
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
                            Hapus File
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
                          BANK_OPTIONS.includes(acc.bankOrWallet.toUpperCase()) ||
                          acc.bankOrWallet.toUpperCase() === "QRIS"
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
                        {acc.bankOrWallet.toUpperCase() === "QRIS" && (
                          <option value="QRIS">QRIS (Legacy)</option>
                        )}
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

                <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <div>
                    <h3 className="text-sm font-bold text-stone-900">
                      QRIS (Upload Gambar Kode QR)
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Unggah gambar kode QRIS agar tamu dapat
                      memindai langsung atau mengunduhnya. Ditampilkan dengan
                      latar putih bersih pada mode terang maupun gelap.
                    </p>
                  </div>

                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    <div className="flex h-40 w-40 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white p-2 shadow-xs">
                      {data.gifts.qrisImageUrl ? (
                        <img
                          src={
                            resolveEditorImageSrc(data.gifts.qrisImageUrl) ??
                            data.gifts.qrisImageUrl
                          }
                          alt="Preview QRIS"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-center text-xs text-stone-400">
                          Belum ada gambar QRIS
                        </span>
                      )}
                    </div>

                    <div className="flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={`inline-flex min-h-[36px] items-center justify-center rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition ${
                            uploadingKey !== null ||
                            imageAssets.length >= limits.maxPhotos
                              ? "cursor-not-allowed bg-stone-400"
                              : "cursor-pointer bg-stone-900 hover:bg-stone-800"
                          }`}
                        >
                          {uploadingKey === "qris"
                            ? "Mengunggah..."
                            : "Upload Gambar QRIS"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            disabled={
                              uploadingKey !== null ||
                              imageAssets.length >= limits.maxPhotos
                            }
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (!file) return;
                              const asset = await uploadImageFile(file, "qris");
                              if (asset) {
                                updateData((prev) => ({
                                  ...prev,
                                  gifts: {
                                    ...prev.gifts,
                                    qrisImageUrl: asset.url,
                                  },
                                }));
                              }
                            }}
                          />
                        </label>

                        {data.gifts.qrisImageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              updateData((prev) => ({
                                ...prev,
                                gifts: {
                                  ...prev.gifts,
                                  qrisImageUrl: undefined,
                                  qrisCaption: undefined,
                                },
                              }))
                            }
                            className="min-h-[36px] rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Hapus QRIS
                          </button>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-700">
                          Pilih dari Foto Terunggah (hemat kuota)
                        </label>
                        <select
                          aria-label="Pilih gambar QRIS dari Foto Terunggah"
                          disabled={imageAssets.length === 0}
                          value={
                            data.gifts.qrisImageUrl &&
                            imageAssets.some(
                              (a) => a.url === data.gifts.qrisImageUrl,
                            )
                              ? data.gifts.qrisImageUrl
                              : ""
                          }
                          onChange={(e) =>
                            updateData((prev) => ({
                              ...prev,
                              gifts: {
                                ...prev.gifts,
                                qrisImageUrl: e.target.value || undefined,
                              },
                            }))
                          }
                          className="mt-1 min-h-[36px] w-full rounded-lg border border-stone-300 bg-white px-3 text-xs text-stone-700 disabled:bg-stone-100 disabled:text-stone-400"
                        >
                          <option value="">
                            {imageAssets.length === 0
                              ? "Belum ada foto terunggah"
                              : "Pilih dari Foto Terunggah"}
                          </option>
                          {imageAssets.map((asset, idx) => (
                            <option key={asset.id} value={asset.url}>
                              {getAssetSelectLabel(asset, idx)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-700">
                          Nama / Keterangan QRIS (opsional)
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          placeholder="Contoh: Andi & Siti"
                          value={data.gifts.qrisCaption ?? ""}
                          onChange={(e) =>
                            updateData((prev) => ({
                              ...prev,
                              gifts: {
                                ...prev.gifts,
                                qrisCaption: e.target.value,
                              },
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>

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
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DDD0] px-4 py-3">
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
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  role="group"
                  aria-label="Mode tampilan preview"
                  className="flex rounded-full border border-[#E6DDD0] bg-[#FAF7F2] p-0.5 text-[11px] font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => handleManualPreviewMode("cover")}
                    className={`rounded-full px-2.5 py-1 transition ${
                      previewMode === "cover"
                        ? "bg-[#1A1816] text-[#FAF7F2]"
                        : "text-[#6B6257] hover:text-[#1A1816]"
                    }`}
                  >
                    Cover
                  </button>
                  <button
                    type="button"
                    onClick={() => handleManualPreviewMode("content")}
                    className={`rounded-full px-2.5 py-1 transition ${
                      previewMode === "content"
                        ? "bg-[#1A1816] text-[#FAF7F2]"
                        : "text-[#6B6257] hover:text-[#1A1816]"
                    }`}
                  >
                    Isi Undangan
                  </button>
                </div>
                <div
                  role="group"
                  aria-label="Ukuran layar preview"
                  className="flex rounded-full border border-[#E6DDD0] bg-[#FAF7F2] p-0.5 text-[11px] font-semibold"
                >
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
            </div>

            {previewValidationError && (
              <div
                role="status"
                className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800"
              >
                <span className="font-semibold">Preview tertahan:</span>{" "}
                {previewValidationError}
              </div>
            )}

            <div className="flex justify-center bg-[#F3EDE2]/70 p-2.5 sm:p-4">
              {previewViewport === "mobile" ? (
                <div className="w-full max-w-[375px] rounded-[2.2rem] border-[7px] border-[#1A1816] bg-[#1A1816] p-1.5 shadow-[0_24px_50px_-24px_rgba(26,24,22,0.38)] sm:rounded-[2.6rem] sm:p-2">
                  <div className="mb-2 flex items-center justify-center">
                    <div className="h-1.5 w-16 rounded-full bg-[#322E2A]" />
                  </div>
                  <div className="h-[72vh] max-h-[680px] min-h-[540px] w-full overflow-hidden rounded-[1.8rem] bg-white sm:h-[640px] sm:rounded-[2rem]">
                    {previewIframe}
                  </div>
                  <div className="mt-2 flex items-center justify-center">
                    <div className="h-1 w-24 rounded-full bg-[#322E2A]" />
                  </div>
                </div>
              ) : (
                <div className="h-[680px] w-full overflow-hidden rounded-xl border border-[#E6DDD0] bg-white transition-all">
                  {previewIframe}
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
          availablePaymentMethods={availablePaymentMethods}
          creditBalance={creditBalance}
          onCreditsUpdated={setCreditBalance}
          onClose={() => setShowCheckoutModal(false)}
        />
      )}
    </div>
  );
}

/* global window, document, navigator, fetch, URLSearchParams, Element, HTMLElement, HTMLImageElement, HTMLFormElement, IntersectionObserver */
(function () {
  const VALID_THEMES = [
    "classic",
    "oat-pearl",
    "matcha-linen",
    "blue-aura",
    "persimmon-clay",
    "jade-mineral",
    "velvet-plum",
    "mocha-suede",
    "lilac-haze",
    "ballet-blush",
    "chrome-slate",
    "honey-amber",
  ];
  const VALID_MODES = ["light", "dark"];

  const root = document.documentElement;
  const params = new URLSearchParams(window.location.search);
  const defaultTheme = root.dataset.defaultTheme || "classic";
  const defaultMode = root.dataset.defaultMode || "light";
  const rawTema = (params.get("tema") || defaultTheme).trim().toLowerCase();
  const rawMode = (params.get("mode") || defaultMode).trim().toLowerCase();
  const tema = VALID_THEMES.includes(rawTema) ? rawTema : "classic";
  const mode = VALID_MODES.includes(rawMode) ? rawMode : "light";
  const themeStyle = root.dataset.themeModeStrategy || "attribute-pair";

  if (themeStyle === "data-theme-only") {
    root.setAttribute("data-theme", mode);
    root.setAttribute("data-color-theme", tema);
    root.setAttribute("data-mode", mode);
  } else {
    root.setAttribute("data-theme", tema);
    root.setAttribute("data-color-theme", tema);
    root.setAttribute("data-mode", mode);
  }

  function showToast(msg) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove("hidden");
    window.setTimeout(() => toast.classList.add("hidden"), 2500);
  }

  // Open invitation cover & start background music if configured
  const btnOpen = document.getElementById("btn-open-invitation");
  const coverOverlay = document.getElementById("cover-overlay");
  const mainApp = document.getElementById("main-app");
  const bgMusic = document.getElementById("bg-music");
  const btnMusicToggle = document.getElementById("btn-music-toggle");

  function syncMusicButtonState(playing) {
    if (!btnMusicToggle) return;
    btnMusicToggle.setAttribute("data-playing", playing ? "true" : "false");
    btnMusicToggle.classList.toggle("is-playing", playing);
    btnMusicToggle.setAttribute(
      "aria-label",
      playing ? "Jeda musik latar" : "Putar musik latar",
    );
  }

  function tryPlayMusic() {
    if (!(bgMusic instanceof window.HTMLAudioElement)) return;
    const playPromise = bgMusic.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => syncMusicButtonState(true))
        .catch(() => syncMusicButtonState(false));
    } else {
      syncMusicButtonState(!bgMusic.paused);
    }
  }

  if (btnMusicToggle && bgMusic instanceof window.HTMLAudioElement) {
    btnMusicToggle.addEventListener("click", () => {
      if (bgMusic.paused) {
        tryPlayMusic();
      } else {
        bgMusic.pause();
        syncMusicButtonState(false);
      }
    });
  }

  if (btnOpen && coverOverlay && mainApp) {
    btnOpen.addEventListener("click", () => {
      coverOverlay.classList.add("closing");
      mainApp.classList.remove("hidden");
      tryPlayMusic();
      window.setTimeout(() => {
        coverOverlay.classList.add("hidden");
      }, 600);
    });
  }

  // Adaptive portrait framing for The Lookbook cover photo (contain wide landscape photos)
  const coverPhotoFull = document.getElementById("cover-photo-full");
  if (coverPhotoFull instanceof HTMLImageElement) {
    const syncCoverPhotoFit = () => {
      const frameMedia = coverPhotoFull.closest(".cover-frame-media");
      if (!frameMedia) return;
      if (
        coverPhotoFull.naturalWidth > 0 &&
        coverPhotoFull.naturalHeight > 0 &&
        coverPhotoFull.naturalWidth / coverPhotoFull.naturalHeight > 1.45
      ) {
        frameMedia.classList.add("is-wide-photo");
      } else {
        frameMedia.classList.remove("is-wide-photo");
      }
    };
    if (coverPhotoFull.complete) {
      syncCoverPhotoFit();
    } else {
      coverPhotoFull.addEventListener("load", syncCoverPhotoFit, { once: true });
    }
  }

  // Cover story slider
  const coverBg = document.getElementById("cover-bg");
  const storyProgress = document.querySelector(".ig-story-progress");
  if (coverBg) {
    let slides = [];
    try {
      const parsed = JSON.parse(coverBg.getAttribute("data-slides") || "[]");
      if (Array.isArray(parsed)) {
        slides = parsed.filter(
          (u) =>
            typeof u === "string" &&
            (u.startsWith("https://") ||
              u.startsWith("/templates/") ||
              u.startsWith("/api/media/")),
        );
      }
    } catch {
      slides = [];
    }

    let currentSlide = 0;
    let slideTimer = 0;

    function renderSlide(index) {
      if (slides.length === 0) return;
      currentSlide = (index + slides.length) % slides.length;
      coverBg.style.backgroundImage = `url('${slides[currentSlide]}')`;

      if (storyProgress) {
        storyProgress.replaceChildren();
        slides.forEach((_, idx) => {
          const bar = document.createElement("div");
          bar.className =
            "ig-story-bar" +
            (idx < currentSlide
              ? " done"
              : idx === currentSlide
                ? " active"
                : "");
          const fill = document.createElement("div");
          fill.className = "ig-story-bar-fill";
          bar.appendChild(fill);
          storyProgress.appendChild(bar);
        });
      }

      if (slides.length > 1) {
        window.clearTimeout(slideTimer);
        slideTimer = window.setTimeout(
          () => renderSlide(currentSlide + 1),
          3500,
        );
      }
    }

    if (slides.length > 0) {
      renderSlide(0);
      if (coverOverlay && slides.length > 1 && storyProgress) {
        coverOverlay.addEventListener("click", (e) => {
          const target = e.target;
          if (target instanceof Element && target.closest("#btn-open-invitation")) {
            return;
          }
          const rect = coverOverlay.getBoundingClientRect();
          const clickX = e.clientX - rect.left;
          renderSlide(clickX < rect.width * 0.35 ? currentSlide - 1 : currentSlide + 1);
        });
      }
    }
  }

  // Countdown timer
  const countdownEl = document.querySelector("[data-countdown-target]");
  if (countdownEl) {
    const targetIso = countdownEl.getAttribute("data-countdown-target") || "";
    const targetMs = new Date(targetIso).getTime();
    if (!Number.isNaN(targetMs)) {
      const updateCountdown = () => {
        const diff = Math.max(0, targetMs - Date.now());
        const days = String(Math.floor(diff / (1000 * 60 * 60 * 24))).padStart(
          2,
          "0",
        );
        const hours = String(
          Math.floor((diff / (1000 * 60 * 60)) % 24),
        ).padStart(2, "0");
        const mins = String(Math.floor((diff / (1000 * 60)) % 60)).padStart(
          2,
          "0",
        );
        const secs = String(Math.floor((diff / 1000) % 60)).padStart(2, "0");

        const cdDays = document.getElementById("cd-days");
        const cdHours = document.getElementById("cd-hours");
        const cdMins = document.getElementById("cd-mins");
        const cdSecs = document.getElementById("cd-secs");
        const heroCd = document.getElementById("hero-countdown");

        if (cdDays) cdDays.textContent = days;
        if (cdHours) cdHours.textContent = hours;
        if (cdMins) cdMins.textContent = mins;
        if (cdSecs) cdSecs.textContent = secs;
        if (heroCd) {
          heroCd.textContent = `${days}h : ${hours}j : ${mins}m : ${secs}d`;
        }
      };

      updateCountdown();
      window.setInterval(updateCountdown, 1000);
    }
  }

  // Copy account / link buttons
  document.querySelectorAll("[data-copy-text]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const text = btn.getAttribute("data-copy-text") || "";
      if (!text) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          showToast("Nomor rekening disalin!");
        });
      }
    });
  });

  // Download QRIS image cleanly (blob download with new-tab fallback)
  document.querySelectorAll("[data-qris-download]").forEach((link) => {
    link.addEventListener("click", async (e) => {
      const href = link.getAttribute("href") || "";
      if (!href) return;
      e.preventDefault();
      const fileName =
        link.getAttribute("data-qris-filename") || "QRIS-Undangan.webp";
      try {
        const res = await fetch(href);
        if (!res.ok) throw new Error("Failed");
        const blob = await res.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(blobUrl);
      } catch {
        window.open(href, "_blank", "noopener,noreferrer");
      }
    });
  });

  // Share buttons
  document.querySelectorAll("[data-share-invitation]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (navigator.share) {
        navigator.share({ title: document.title, url: window.location.href });
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(window.location.href).then(() => {
          showToast("Link undangan disalin!");
        });
      }
    });
  });

  // Instawedding like & bookmark interactions
  function toggleLikeBtn(btn) {
    btn.classList.toggle("liked");
    const post = btn.closest(".ig-post");
    const numEl = post ? post.querySelector(".like-num") : null;
    if (numEl) {
      const current =
        Number.parseInt((numEl.textContent || "").replace(/,/g, ""), 10) ||
        1204;
      const next = btn.classList.contains("liked") ? current + 1 : current - 1;
      numEl.textContent = next.toLocaleString("en-US");
    }
  }

  document.querySelectorAll("[data-like-btn]").forEach((btn) => {
    btn.addEventListener("click", () => toggleLikeBtn(btn));
  });

  document.querySelectorAll("[data-like-container]").forEach((container) => {
    container.addEventListener("dblclick", () => {
      const heart = container.querySelector(".double-tap-heart");
      if (heart) {
        heart.classList.add("show");
        window.setTimeout(() => heart.classList.remove("show"), 700);
      }
      const post = container.closest(".ig-post");
      const btn = post ? post.querySelector("[data-like-btn]") : null;
      if (btn && !btn.classList.contains("liked")) {
        toggleLikeBtn(btn);
      }
    });
  });

  document.querySelectorAll("[data-bookmark-btn]").forEach((btn) => {
    btn.addEventListener("click", () => btn.classList.toggle("saved"));
  });

  // Lightbox
  const lightbox = document.getElementById("lightbox");
  const lightboxImage = document.getElementById("lightboxImage");
  const closeButton = document.getElementById("lightboxClose");
  const prevButton = document.getElementById("lightboxPrev");
  const nextButton = document.getElementById("lightboxNext");
  const counterEl = document.getElementById("lightboxCounter");
  const captionEl = document.getElementById("lightboxCaption");

  if (lightbox && lightboxImage instanceof HTMLImageElement && closeButton) {
    const galleryImages = Array.from(
      document.querySelectorAll("#gallery-grid img"),
    );
    const profileImages = Array.from(
      document.querySelectorAll("#bride-photo, #groom-photo"),
    );
    const storyImages = Array.from(
      document.querySelectorAll("#story-carousel .story-slide img"),
    );
    const qrisImages = Array.from(
      document.querySelectorAll("[data-qris-lightbox]"),
    );

    let currentList = [];
    let currentIndex = 0;
    let captionType = "";

    function setCaption(title, subtitle) {
      if (!captionEl) return;
      captionEl.replaceChildren();
      if (!title && !subtitle) {
        captionEl.classList.remove("visible");
        return;
      }
      const strong = document.createElement("strong");
      strong.textContent = title;
      const span = document.createElement("span");
      span.textContent = subtitle;
      captionEl.appendChild(strong);
      captionEl.appendChild(span);
      captionEl.classList.add("visible");
    }

    function updateLightboxView() {
      const img = currentList[currentIndex];
      if (!(img instanceof HTMLImageElement)) return;
      lightboxImage.src = img.src;
      lightboxImage.alt = img.alt || "Preview";

      const showNav = currentList.length > 1;
      if (prevButton) prevButton.classList.toggle("visible", showNav);
      if (nextButton) nextButton.classList.toggle("visible", showNav);
      if (counterEl) {
        counterEl.classList.toggle("visible", showNav);
        counterEl.textContent = showNav
          ? `${currentIndex + 1} / ${currentList.length}  Geser atau klik panah`
          : "";
      }

      if (captionType === "story") {
        const slide = img.closest(".story-slide");
        const badge =
          slide?.querySelector(".story-badge")?.textContent?.trim() || "";
        const date =
          slide?.querySelector(".story-date")?.textContent?.trim() || "";
        const text =
          slide?.querySelector(".story-text")?.textContent?.trim() || "";
        setCaption(`${badge}${date ? ` ${date}` : ""}`, text);
      } else if (captionType === "profile") {
        const card = img.closest(
          ".couple-profile-card, .couple-photo-card",
        );
        const role =
          card?.querySelector(".couple-role")?.textContent?.trim() || "";
        const name = card?.querySelector("h3")?.textContent?.trim() || "";
        const parents =
          card?.querySelector(".couple-parents")?.textContent?.trim() || "";
        setCaption(`${role ? `${role} • ` : ""}${name}`, parents);
      } else if (captionType === "gallery") {
        const title =
          img.getAttribute("data-title") || `Galeri Foto • #${currentIndex + 1}`;
        const caption =
          img.getAttribute("data-caption") || "Moments Together";
        setCaption(title, caption);
      } else {
        setCaption("", "");
      }
    }

    function openLightbox(list, index, type) {
      currentList = list;
      currentIndex = index;
      captionType = type;
      updateLightboxView();
      lightbox.classList.remove("hidden");
      lightbox.classList.add("active");
      document.body.style.overflow = "hidden";
    }

    function closeLightbox() {
      lightbox.classList.remove("active");
      if (lightbox.hasAttribute("data-uses-hidden")) {
        lightbox.classList.add("hidden");
      }
      document.body.style.overflow = "";
    }

    function showPrev() {
      if (currentList.length <= 1) return;
      currentIndex =
        (currentIndex - 1 + currentList.length) % currentList.length;
      updateLightboxView();
    }

    function showNext() {
      if (currentList.length <= 1) return;
      currentIndex = (currentIndex + 1) % currentList.length;
      updateLightboxView();
    }

    galleryImages.forEach((img, idx) => {
      if (img instanceof HTMLElement) img.style.cursor = "pointer";
      img.addEventListener("click", () =>
        openLightbox(galleryImages, idx, "gallery"),
      );
    });
    profileImages.forEach((img, idx) => {
      if (img instanceof HTMLElement) img.style.cursor = "pointer";
      img.addEventListener("click", () =>
        openLightbox(profileImages, idx, "profile"),
      );
    });
    storyImages.forEach((img, idx) => {
      if (img instanceof HTMLElement) img.style.cursor = "pointer";
      img.addEventListener("click", () =>
        openLightbox(storyImages, idx, "story"),
      );
    });
    qrisImages.forEach((img, idx) => {
      if (img instanceof HTMLElement) img.style.cursor = "pointer";
      img.addEventListener("click", () =>
        openLightbox(qrisImages, idx, "gallery"),
      );
    });

    closeButton.addEventListener("click", closeLightbox);
    if (prevButton) {
      prevButton.addEventListener("click", (e) => {
        e.stopPropagation();
        showPrev();
      });
    }
    if (nextButton) {
      nextButton.addEventListener("click", (e) => {
        e.stopPropagation();
        showNext();
      });
    }
    lightbox.addEventListener("click", (e) => {
      if (e.target === lightbox) closeLightbox();
    });
    document.addEventListener("keydown", (e) => {
      if (!lightbox.classList.contains("active")) return;
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowLeft") showPrev();
      if (e.key === "ArrowRight") showNext();
    });

    let touchStartX = 0;
    lightbox.addEventListener(
      "touchstart",
      (e) => {
        touchStartX = e.changedTouches[0]?.screenX || 0;
      },
      { passive: true },
    );
    lightbox.addEventListener(
      "touchend",
      (e) => {
        const diff = (e.changedTouches[0]?.screenX || 0) - touchStartX;
        if (Math.abs(diff) > 45) {
          if (diff > 0) showPrev();
          else showNext();
        }
      },
      { passive: true },
    );
  }

  // Scroll reveal animation (Airmail & Boarding Pass)
  if (mainApp && mainApp.hasAttribute("data-reveal-scroll")) {
    const targets = document.querySelectorAll(
      ".scrapbook-intro, .chapters-bar, .scrapbook-card, .scrapbook-footer",
    );
    if (
      mainApp.getAttribute("data-embed-mode") === "true" ||
      !("IntersectionObserver" in window)
    ) {
      targets.forEach((el) => el.classList.add("is-visible"));
    } else {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
            } else {
              entry.target.classList.remove("is-visible");
            }
          });
        },
        { threshold: 0.08 },
      );
      targets.forEach((el) => {
        el.classList.add("reveal-on-scroll");
        observer.observe(el);
      });
    }
  }

  // Auto-focus requested section when opened directly in content mode
  if (mainApp && !mainApp.classList.contains("hidden")) {
    const focusId = mainApp.getAttribute("data-focus-section");
    if (focusId) {
      const target = document.getElementById(focusId);
      if (target) {
        window.requestAnimationFrame(() => {
          const top = target.getBoundingClientRect().top + window.scrollY - 64;
          window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
        });
      }
    }
  }

  // RSVP & Wishes handling (UI simulation in preview mode vs internal D1 API in live mode)
  const rsvpForm = document.getElementById("rsvp-form");
  const wishesList = document.getElementById("wishes-list");

  const ATTENDANCE_LABELS = {
    hadir: "Hadir",
    tidak_hadir: "Tidak Hadir",
    ragu: "Masih Ragu",
  };

  function createWishNode(wish, isFullFoto) {
    const item = document.createElement("div");
    item.className = isFullFoto ? "rsvp-item wish-item" : "wish-item";

    const header = document.createElement("div");
    header.className = isFullFoto ? "rsvp-item-header wish-header" : "wish-header";

    const strong = document.createElement("strong");
    strong.className = isFullFoto ? "rsvp-item-name wish-name" : "wish-name";
    strong.textContent = wish.guestName || "";

    const badge = document.createElement("span");
    badge.className = isFullFoto ? "rsvp-item-badge wish-status" : "wish-status";
    badge.textContent = ATTENDANCE_LABELS[wish.attendance] || "Hadir";

    header.appendChild(strong);
    header.appendChild(badge);
    item.appendChild(header);

    if (wish.message) {
      const msg = document.createElement("p");
      msg.className = isFullFoto
        ? "rsvp-item-message wish-message"
        : "wish-message";
      msg.textContent = wish.message;
      item.appendChild(msg);
    }

    return item;
  }

  function appendWishNode(wish) {
    if (!wishesList) return;
    const isFullFoto = wishesList.classList.contains("rsvp-list");
    wishesList.prepend(createWishNode(wish, isFullFoto));
  }

  function renderWishesList(items) {
    if (!wishesList) return;
    const isFullFoto = wishesList.classList.contains("rsvp-list");
    const fragment = document.createDocumentFragment();
    items.forEach((wish) => {
      fragment.appendChild(createWishNode(wish, isFullFoto));
    });
    wishesList.replaceChildren(fragment);
  }

  const runtimeSourceEl = rsvpForm || wishesList;
  const runtimeIsPreview =
    runtimeSourceEl?.getAttribute("data-preview") === "true";
  const runtimeSlug = runtimeSourceEl?.getAttribute("data-slug") || "";

  async function loadPublicWishes() {
    if (!wishesList || runtimeIsPreview || !runtimeSlug) return;
    try {
      const res = await fetch(
        `/api/public/invitations/${encodeURIComponent(runtimeSlug)}/rsvps`,
      );
      if (!res.ok) return;
      const body = await res.json();
      if (body.ok && body.data && Array.isArray(body.data.rsvps)) {
        renderWishesList(body.data.rsvps);
      }
    } catch {
      // Keep SSR-rendered wishes if network fetch fails
    }
  }

  if (wishesList && !runtimeIsPreview && runtimeSlug) {
    void loadPublicWishes();
  }

  if (rsvpForm instanceof HTMLFormElement) {
    const isPreview = rsvpForm.getAttribute("data-preview") === "true";
    const slug = rsvpForm.getAttribute("data-slug") || "";
    const siteKey = rsvpForm.getAttribute("data-turnstile-sitekey") || "";
    const turnstileEl = document.getElementById("rsvp-turnstile");
    let turnstileToken = "";
    let turnstileWidgetId;

    if (!isPreview && turnstileEl && siteKey && siteKey !== "mock") {
      const mountTurnstile = () => {
        if (!window.turnstile || turnstileWidgetId !== undefined) return;
        turnstileWidgetId = window.turnstile.render(turnstileEl, {
          sitekey: siteKey,
          callback: (token) => {
            turnstileToken = token;
          },
          "expired-callback": () => {
            turnstileToken = "";
          },
          "error-callback": () => {
            turnstileToken = "";
          },
        });
      };

      if (window.turnstile) {
        mountTurnstile();
      } else {
        const script = document.createElement("script");
        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = mountTurnstile;
        document.head.appendChild(script);
      }
    }

    rsvpForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const nameInput = document.getElementById("rsvp-name");
      const statusSelect = document.getElementById("rsvp-status");
      const guestsInput = document.getElementById("rsvp-guests");
      const msgInput = document.getElementById("rsvp-message");

      const guestName =
        nameInput && "value" in nameInput ? String(nameInput.value).trim() : "";
      const attendance =
        statusSelect && "value" in statusSelect
          ? String(statusSelect.value)
          : "hadir";
      const guestCount =
        guestsInput && "value" in guestsInput
          ? Number.parseInt(String(guestsInput.value), 10) || 1
          : 1;
      const message =
        msgInput && "value" in msgInput ? String(msgInput.value).trim() : "";

      if (isPreview || !slug) {
        if (guestName && message) {
          appendWishNode({ guestName, attendance, guestCount, message });
        }
        showToast(
          "Mode preview: ucapan simulasi ditampilkan (tidak disimpan ke D1).",
        );
        rsvpForm.reset();
        return;
      }

      const hiddenTokenInput = rsvpForm.querySelector(
        'input[name="cf-turnstile-response"]',
      );
      const effectiveToken =
        turnstileToken ||
        (hiddenTokenInput && "value" in hiddenTokenInput
          ? String(hiddenTokenInput.value)
          : "") ||
        (!siteKey || siteKey === "mock" ? "mock-turnstile-token" : "");

      if (!effectiveToken) {
        showToast("Selesaikan verifikasi anti-bot terlebih dahulu.");
        return;
      }

      try {
        const res = await fetch(
          `/api/public/invitations/${encodeURIComponent(slug)}/rsvp`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              guestName,
              attendance,
              guestCount,
              message,
              turnstileToken: effectiveToken,
            }),
          },
        );
        const body = await res.json();
        if (!res.ok || !body.ok) {
          showToast(
            (body.error && body.error.message) || "Gagal mengirim ucapan.",
          );
          return;
        }

        if (body.data && body.data.rsvp) {
          appendWishNode(body.data.rsvp);
        }
        rsvpForm.reset();
        if (window.turnstile && turnstileWidgetId !== undefined) {
          window.turnstile.reset(turnstileWidgetId);
          turnstileToken = "";
        }
        showToast("Terima kasih atas konfirmasi kehadiran & doa restu Anda!");
      } catch {
        showToast("Gagal terhubung ke server. Silakan coba lagi.");
      }
    });
  }
})();

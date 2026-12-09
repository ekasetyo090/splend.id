/* global window, document, navigator, URLSearchParams, Element, HTMLElement, HTMLImageElement, HTMLFormElement, IntersectionObserver */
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

  // Open invitation cover
  const btnOpen = document.getElementById("btn-open-invitation");
  const coverOverlay = document.getElementById("cover-overlay");
  const mainApp = document.getElementById("main-app");
  if (btnOpen && coverOverlay && mainApp) {
    btnOpen.addEventListener("click", () => {
      coverOverlay.classList.add("closing");
      mainApp.classList.remove("hidden");
      window.setTimeout(() => {
        coverOverlay.classList.add("hidden");
      }, 500);
    });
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
            (u.startsWith("https://") || u.startsWith("/templates/")),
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
    if (!("IntersectionObserver" in window)) {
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

  // Preview/demo RSVP form feedback
  const rsvpForm = document.getElementById("rsvp-form");
  if (rsvpForm instanceof HTMLFormElement) {
    rsvpForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const isPreview = rsvpForm.getAttribute("data-preview") === "true";
      showToast(
        isPreview
          ? "Mode demo: ucapan akan tersimpan di halaman undangan aktif."
          : "Terima kasih atas konfirmasi kehadiran & doa restu Anda!",
      );
      rsvpForm.reset();
    });
  }
})();

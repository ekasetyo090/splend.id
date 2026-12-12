import { Buffer } from "node:buffer";
import { expect, test } from "@playwright/test";

// Minimal valid 1x1 PNG image (67 bytes) for client-side WebP compression & R2 upload
const SAMPLE_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

test("full user journey: Showcase -> Demo -> Email+Password Register -> Edit & Upload -> Mock Payment -> Publish -> Public /u/[slug]?to=... -> RSVP -> Dashboard", async ({
  page,
}) => {
  const uniqueSuffix = Date.now().toString(36);
  const testEmail = `e2e-${uniqueSuffix}@example.com`;
  const testSlug = `e2e-andi-siti-${uniqueSuffix}`;
  const customBrideNick = `Ratu${uniqueSuffix.slice(-3)}`;
  const customGroomNick = `Bagus${uniqueSuffix.slice(-3)}`;
  const guestDisplayName = "Budi Santoso";
  const rsvpMessage = `Selamat menempuh hidup baru! (${uniqueSuffix})`;

  // 1. Showcase -> verify all 6 template thumbnails load cleanly, then click Live Demo `the-wedding-times`
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Undangan Pernikahan Digital/i }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/Dear Cupid/);
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
    "content",
    "Dear Cupid",
  );

  const thumbnailImages = page.locator("#template-catalog-grid article img");
  await expect(thumbnailImages).toHaveCount(6);
  const thumbCount = await thumbnailImages.count();
  for (let i = 0; i < thumbCount; i++) {
    const img = thumbnailImages.nth(i);
    await img.scrollIntoViewIfNeeded();
    await expect(img).toHaveAttribute(
      "src",
      /^\/templates\/[a-z0-9-]+\/thumbnail\.png$/,
    );
    await expect
      .poll(async () =>
        img.evaluate(
          (el: HTMLImageElement) => el.complete && el.naturalWidth > 0,
        ),
      )
      .toBe(true);
  }

  await expect(
    page.locator("#harga").getByText("Aktif 6 bulan sejak aktivasi"),
  ).toBeVisible();
  await page
    .locator("#faq summary", {
      hasText: "Berapa lama masa aktif undangan",
    })
    .click();
  await expect(
    page
      .locator("#faq")
      .getByText(/dihitung sejak tanggal undangan diaktifkan/i),
  ).toBeVisible();

  await page.locator('a[href="/demo/the-wedding-times"]').click();
  await expect(page).toHaveURL(/\/demo\/the-wedding-times$/);
  await expect(page.getByText("LIVE DEMO PREVIEW")).toBeVisible();

  // 2. Click "Gunakan Template" -> redirects to /login?redirect=...
  await page.locator('a[href="/dashboard?template=the-wedding-times"]').click();
  await expect(page).toHaveURL(/\/login\?redirect=/);
  await expect(page.locator('form[data-hydrated="true"]')).toBeVisible();

  // 3. Register with Email + Password -> Pre-Signup OTP verification via /api/auth/mock-outbox
  await expect(
    page.getByRole("heading", { name: /Masuk atau Daftar/i }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Lanjutkan dengan Google/i }),
  ).toBeDisabled();
  await expect(page.getByTestId("google-oauth-disabled-info")).toBeVisible();

  await page.getByRole("tab", { name: "Daftar" }).click();
  await page.locator("#register-name").fill("Andi & Siti");
  await page.locator("#register-email").fill(testEmail);

  const registerSubmitBtn = page.getByRole("button", {
    name: "Kirim Kode Verifikasi",
  });
  await page.locator("#register-password").fill("password123");
  await expect(page.getByTestId("register-strength-label")).toHaveText("Sedang");
  await expect(registerSubmitBtn).toBeDisabled();

  await page.locator("#register-password").fill("PasswordE2E123!");
  await expect(page.getByTestId("register-strength-label")).toHaveText(
    "Sangat Kuat",
  );
  await page.locator("#register-confirm-password").fill("BedaPassword123!");
  await expect(page.getByTestId("register-confirm-mismatch")).toBeVisible();
  await expect(registerSubmitBtn).toBeDisabled();

  await page.locator("#register-confirm-password").fill("PasswordE2E123!");
  await expect(page.getByTestId("register-confirm-mismatch")).toHaveCount(0);
  await expect(registerSubmitBtn).toBeEnabled();
  await registerSubmitBtn.click();

  await expect(page.locator("#register-otp")).toBeVisible();
  const outboxRes = await page.request.get(
    `/api/auth/mock-outbox?email=${encodeURIComponent(testEmail)}`,
  );
  expect(outboxRes.ok()).toBe(true);
  const outboxJson = (await outboxRes.json()) as {
    ok: boolean;
    data: { email: { text: string } };
  };
  const otpMatch = outboxJson.data.email.text.match(/\b(\d{6})\b/);
  expect(otpMatch?.[1]).toBeTruthy();

  await page.locator("#register-otp").fill(otpMatch![1]);
  await page
    .getByRole("button", { name: "Verifikasi & Masuk ke Dashboard" })
    .click();

  // 4. Dashboard: verify error StatusToast stays in viewport when scrolled down, then create draft invitation
  await expect(page).toHaveURL(/\/dashboard\?template=the-wedding-times/);
  await expect(page.locator('form[data-hydrated="true"]')).toBeVisible();
  await page.locator("#create-slug").scrollIntoViewIfNeeded();
  await page.locator("#create-slug").fill("admin");
  await page.getByRole("button", { name: "Buat & Buka Editor" }).click();

  const errorToast = page.locator('[data-testid="status-toast"][role="alert"]');
  await expect(errorToast).toBeVisible();
  const dashboardScrollY = await page.evaluate(() => window.scrollY);
  expect(dashboardScrollY).toBeGreaterThan(0);
  const errorToastBox = await errorToast.boundingBox();
  const dashboardViewport = page.viewportSize()!;
  expect(errorToastBox).not.toBeNull();
  expect(errorToastBox!.y).toBeGreaterThanOrEqual(0);
  expect(errorToastBox!.y + errorToastBox!.height).toBeLessThanOrEqual(
    dashboardViewport.height,
  );
  await errorToast.getByRole("button", { name: "Tutup notifikasi" }).click();
  await expect(errorToast).toHaveCount(0);

  await page.locator("#create-slug").fill(testSlug);
  await page.getByRole("button", { name: "Buat & Buka Editor" }).click();

  await expect(page).toHaveURL(/\/dashboard\/invitations\/[^/]+\/edit$/);
  await page.waitForLoadState("load");
  const editUrl = page.url();
  const invitationIdMatch = editUrl.match(/\/dashboard\/invitations\/([^/]+)\/edit$/);
  expect(invitationIdMatch?.[1]).toBeTruthy();
  const invitationId = invitationIdMatch![1];

  // 5. Verify Cover & Info helper text, edit couple info, test Live Preview auto-content & validation indicator, upload 1 image, and save
  await page.getByRole("button", { name: "Cover & Info", exact: true }).click();
  await expect(
    page.getByText(/preview link saat dibagikan di/i),
  ).toBeVisible();

  await page.getByRole("button", { name: "Mempelai", exact: true }).click();
  const previewFrame = page.frameLocator('iframe[title="Live Preview Undangan"]');
  await expect(previewFrame.locator("#main-app")).not.toHaveClass(/hidden/);
  await expect(
    previewFrame.locator('[aria-label*="DRAFT PREVIEW"]'),
  ).toHaveCount(0);

  const brideCard = page
    .locator("div.rounded-xl", { hasText: "Mempelai Wanita" })
    .first();
  const brideNickInput = brideCard.locator('input[maxlength="40"]');

  // Clearing a required field holds preview update and shows friendly validation indicator
  await brideNickInput.fill("");
  await expect(page.getByText(/Preview tertahan:/i)).toBeVisible();

  await brideNickInput.fill(customBrideNick);
  await expect(page.getByText(/Preview tertahan:/i)).toHaveCount(0);

  // Verify Live Preview reflects the edited bride nickname while keeping #cover-couple-name in DOM
  await expect(previewFrame.locator("#cover-couple-name")).toContainText(
    customBrideNick,
  );
  await expect(previewFrame.locator("#bio-couple-name")).toContainText(
    customBrideNick,
  );

  // Upload 1 gallery image
  await page.getByRole("button", { name: "Galeri", exact: true }).click();
  const galleryFileInput = page
    .locator('label:has-text("Upload Foto Galeri") input[type="file"]');
  await galleryFileInput.setInputFiles({
    name: "prewedding-e2e.png",
    mimeType: "image/png",
    buffer: SAMPLE_PNG_BUFFER,
  });

  await expect(
    page.getByText(/Foto berhasil dioptimalkan/i),
  ).toBeVisible();
  await expect(
    page.getByText(/File Media Tersimpan \(1\)/i),
  ).toBeVisible();

  // Verify "Background Ikon Navigasi (Opsional)" 6-slot UI: reuse uploaded photo & reset
  await expect(
    page.getByRole("heading", { name: /Background Ikon Navigasi/i }),
  ).toBeVisible();
  const coupleNavSlot = page.locator('[data-nav-thumb-slot="couple"]');
  const coupleNavSelect = coupleNavSlot.locator("select");
  const uploadedAssetValue = await coupleNavSelect
    .locator("option")
    .nth(1)
    .getAttribute("value");
  expect(uploadedAssetValue).toBeTruthy();
  await coupleNavSelect.selectOption(uploadedAssetValue!);
  await expect(
    coupleNavSlot.locator('img[alt="Background Mempelai"]'),
  ).toBeVisible();
  await coupleNavSlot.getByRole("button", { name: "Reset Otomatis" }).click();
  await expect(coupleNavSlot.getByText("Otomatis", { exact: true })).toBeVisible();
  await coupleNavSelect.selectOption(uploadedAssetValue!);

  await page.getByRole("button", { name: "Simpan Perubahan" }).click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const saveToast = page.locator('[data-testid="status-toast"][role="status"]');
  await expect(saveToast).toContainText(
    "Perubahan undangan berhasil disimpan.",
  );
  const saveToastBox = await saveToast.boundingBox();
  const editorViewport = page.viewportSize()!;
  expect(saveToastBox).not.toBeNull();
  expect(saveToastBox!.y).toBeGreaterThanOrEqual(0);
  expect(saveToastBox!.y + saveToastBox!.height).toBeLessThanOrEqual(
    editorViewport.height,
  );

  // Edit groom nickname WITHOUT clicking "Simpan Perubahan" manually to verify auto-save before Checkout
  await page.getByRole("button", { name: "Mempelai", exact: true }).click();
  const groomCard = page
    .locator("div.rounded-xl", { hasText: "Mempelai Pria" })
    .first();
  await groomCard.locator('input[maxlength="40"]').fill(customGroomNick);

  // 6. Activate 6-month plan -> auto-saves dirty changes before opening CheckoutModal -> MockPaymentAdapter checkout -> Simulate PAID -> Published
  await page.getByRole("button", { name: "Aktifkan & Bayar" }).click();
  const checkoutDialog = page.getByRole("dialog");
  await expect(
    checkoutDialog.getByRole("heading", { name: "Aktifkan Undangan Dear Cupid" }),
  ).toBeVisible();
  await expect(
    checkoutDialog.getByText(/Aktif 6 bulan sejak aktivasi/i),
  ).toBeVisible();
  await expect(
    checkoutDialog.getByText(/bukan sejak tanggal acara/i),
  ).toBeVisible();

  await page.getByRole("button", { name: /Bayar Rp/i }).click();
  await expect(page).toHaveURL(/\/dashboard\/orders\/INV-/);
  await page.waitForLoadState("load");

  await expect(page.getByText("Menunggu Pembayaran")).toBeVisible();
  await page
    .getByRole("button", { name: "Simulasi Pembayaran Sukses (PAID)" })
    .click();

  await expect(
    page.getByText("Pembayaran Berhasil", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("published", { exact: true })).toBeVisible();

  // 7. Open public invitation `/u/[slug]?to=Budi+Santoso` -> verify guest name, auto-saved couple names, footer branding -> submit RSVP
  await page.goto(`/u/${testSlug}?to=Budi+Santoso`);
  await page.waitForLoadState("load");
  await expect(page.locator("#guest-name")).toHaveText(guestDisplayName);
  await expect(page.locator("#cover-couple-name")).toContainText(customBrideNick);
  await expect(page.locator("#cover-couple-name")).toContainText(customGroomNick);

  await page.locator("#btn-open-invitation").click();
  await expect(page.locator("#main-app")).not.toHaveClass(/hidden/);
  await expect(page.locator("#story-thumb-2")).toHaveAttribute(
    "src",
    /\/api\/media\//,
  );
  await expect(page.locator("#credit-branding")).toContainText("Dear Cupid");
  await expect(
    page.locator('#credit-branding a[href="https://dearcupid.my.id"]'),
  ).toContainText("Buat Undangan Digital Anda");

  await page.locator("#rsvp-name").fill(guestDisplayName);
  await page.locator("#rsvp-status").selectOption("hadir");
  await page.locator("#rsvp-guests").fill("2");
  await page.locator("#rsvp-message").fill(rsvpMessage);

  await page.getByRole("button", { name: "Kirim Ucapan" }).click();
  await expect(page.locator("#wishes-list")).toContainText(rsvpMessage);
  await expect(page.locator("#wishes-list")).toContainText(guestDisplayName);

  // 8. Return to Client Dashboard and verify invitation is Published & RSVP appears in table
  await page.goto("/dashboard");
  await page.waitForLoadState("load");
  await expect(page.getByRole("article").getByText(`/u/${testSlug}`)).toBeVisible();
  await expect(page.getByText("Aktif (Published)").first()).toBeVisible();

  await page.goto(`/dashboard/invitations/${invitationId}/guests`);
  await page.waitForLoadState("load");
  await page.getByRole("button", { name: /RSVP & Ucapan/i }).click();

  await expect(page.getByText(guestDisplayName, { exact: true })).toBeVisible();
  await expect(page.getByText("Hadir (2 tamu)", { exact: true })).toBeVisible();
  await expect(page.getByText(rsvpMessage, { exact: true })).toBeVisible();
});

test("mobile viewport (390x844): no horizontal overflow on /, /login, and /dashboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // 1. Showcase (`/`) mobile responsiveness & hamburger menu
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Undangan Pernikahan Digital/i }),
  ).toBeVisible();
  const showcaseOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(showcaseOverflow).toBe(true);

  const landingMenuBtn = page.locator("#btn-landing-mobile-menu");
  await expect(landingMenuBtn).toBeVisible();
  await landingMenuBtn.click();
  await expect(page.locator("#landing-mobile-drawer")).toBeVisible();

  // 2. Login (`/login`) mobile responsiveness + authenticate for `/dashboard`
  const suffix = Date.now().toString(36);
  const mobileEmail = `mobile-${suffix}@example.com`;
  await page.goto("/login");
  await expect(page.locator('form[data-hydrated="true"]')).toBeVisible();
  const loginOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(loginOverflow).toBe(true);

  await page.getByRole("tab", { name: "Daftar" }).click();
  await page.locator("#register-name").fill("Mobile Tester");
  await page.locator("#register-email").fill(mobileEmail);
  await page.locator("#register-password").fill("MobilePass123!");
  await page.locator("#register-confirm-password").fill("MobilePass123!");
  await page.getByRole("button", { name: "Kirim Kode Verifikasi" }).click();

  await expect(page.locator("#register-otp")).toBeVisible();
  const mobileOutboxRes = await page.request.get(
    `/api/auth/mock-outbox?email=${encodeURIComponent(mobileEmail)}`,
  );
  expect(mobileOutboxRes.ok()).toBe(true);
  const mobileOutboxJson = (await mobileOutboxRes.json()) as {
    ok: boolean;
    data: { email: { text: string } };
  };
  const mobileOtpMatch = mobileOutboxJson.data.email.text.match(/\b(\d{6})\b/);
  expect(mobileOtpMatch?.[1]).toBeTruthy();

  await page.locator("#register-otp").fill(mobileOtpMatch![1]);
  await page
    .getByRole("button", { name: "Verifikasi & Masuk ke Dashboard" })
    .click();

  // 3. Dashboard (`/dashboard`) mobile responsiveness & hamburger menu
  await expect(page).toHaveURL(/\/dashboard/);
  await page.waitForLoadState("load");
  const dashboardOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(dashboardOverflow).toBe(true);
  await expect(page.locator("#btn-dashboard-mobile-menu")).toBeVisible();
});

test("live /u/[slug] full-foto renders edge-to-edge full-screen on desktop and mobile", async ({
  page,
}) => {
  const suffix = Date.now().toString(36);
  const email = `fullfoto-${suffix}@example.com`;
  const slug = `e2e-full-foto-${suffix}`;

  await page.goto("/login");
  await expect(page.locator('form[data-hydrated="true"]')).toBeVisible();
  await page.getByRole("tab", { name: "Daftar" }).click();
  await page.locator("#register-name").fill("Full Foto Tester");
  await page.locator("#register-email").fill(email);
  await page.locator("#register-password").fill("FullFotoPass123!");
  await page.locator("#register-confirm-password").fill("FullFotoPass123!");
  await page.getByRole("button", { name: "Kirim Kode Verifikasi" }).click();

  await expect(page.locator("#register-otp")).toBeVisible();
  const outboxRes = await page.request.get(
    `/api/auth/mock-outbox?email=${encodeURIComponent(email)}`,
  );
  expect(outboxRes.ok()).toBe(true);
  const outboxJson = (await outboxRes.json()) as {
    ok: boolean;
    data: { email: { text: string } };
  };
  const otpMatch = outboxJson.data.email.text.match(/\b(\d{6})\b/);
  expect(otpMatch?.[1]).toBeTruthy();

  await page.locator("#register-otp").fill(otpMatch![1]);
  await page
    .getByRole("button", { name: "Verifikasi & Masuk ke Dashboard" })
    .click();

  await page.waitForURL(/\/dashboard/);
  await page.goto("/dashboard?template=full-foto");
  await expect(page.locator('form[data-hydrated="true"]')).toBeVisible();
  await page.locator("#create-slug").fill(slug);
  await page.getByRole("button", { name: "Buat & Buka Editor" }).click();
  await page.waitForURL(/\/dashboard\/invitations\/[^/]+\/edit$/);

  await page.getByRole("button", { name: "Aktifkan & Bayar" }).click();
  await page.getByRole("button", { name: /Bayar Rp/i }).click();
  await page.waitForURL(/\/dashboard\/orders\/INV-/);
  await page
    .getByRole("button", { name: "Simulasi Pembayaran Sukses (PAID)" })
    .click();
  await expect(
    page.getByText("Pembayaran Berhasil", { exact: true }),
  ).toBeVisible();

  const viewports = [
    { width: 1280, height: 720, query: "" },
    { width: 1440, height: 900, query: "?tema=oat-pearl&mode=dark" },
    { width: 390, height: 844, query: "" },
  ];

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`/u/${slug}${vp.query}`, { waitUntil: "networkidle" });

    // Verify Lookbook editorial cover fits within 100dvh with no overflow before opening
    const coverMetrics = await page.evaluate(() => {
      const cover = document.getElementById("cover-overlay")!;
      const frame = document.querySelector(".cover-editorial-frame")!.getBoundingClientRect();
      const btn = document.getElementById("btn-open-invitation")!.getBoundingClientRect();
      return {
        coverHeight: cover.getBoundingClientRect().height,
        coverScrollHeight: cover.scrollHeight,
        innerHeight: window.innerHeight,
        frameTop: frame.top,
        btnBottom: btn.bottom,
      };
    });
    expect(coverMetrics.frameTop).toBeGreaterThanOrEqual(0);
    expect(coverMetrics.btnBottom).toBeLessThanOrEqual(coverMetrics.innerHeight + 1);
    expect(coverMetrics.coverScrollHeight).toBeLessThanOrEqual(coverMetrics.innerHeight + 1);

    await page.locator("#btn-open-invitation").click();
    await expect(page.locator("#main-app")).not.toHaveClass(/hidden/);
    await page.waitForTimeout(650);
    await expect(page.locator("#cover-overlay")).toBeHidden();

    const metrics = await page.evaluate(() => {
      const clientWidth = document.documentElement.clientWidth;
      const bodyStyle = getComputedStyle(document.body);
      const topbarRect = document
        .querySelector(".topbar-float")!
        .getBoundingClientRect();
      const hero = document.getElementById("hero-post")!;
      const heroRect = hero.getBoundingClientRect();
      const bgStyle = getComputedStyle(
        document.getElementById("hero-full-bg")!,
      );
      const imgStyle = getComputedStyle(
        document.getElementById("profile-avatar")!,
      );
      const scrimStyle = getComputedStyle(
        document.querySelector(".hero-full-scrim")!,
      );
      const cdRect = document
        .getElementById("countdown-timer")!
        .getBoundingClientRect();

      const photoSelectors = [
        "#quote-section",
        "#gift-section",
        "#rsvp-section",
        ".footer-photo-banner",
      ];
      const photoSections = photoSelectors.map((selector) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const style = getComputedStyle(el);
        return {
          selector,
          backgroundAttachment: style.backgroundAttachment,
          backgroundImage: style.backgroundImage,
          backgroundSize: style.backgroundSize,
          backgroundRepeat: style.backgroundRepeat,
          contain: style.contain,
        };
      });
      const sharedFixedBgAttachment = getComputedStyle(
        document.getElementById("shared-fixed-bg")!,
      ).backgroundAttachment;
      const sectionBgImgCount = document.querySelectorAll(".section-bg-img").length;

      return {
        clientWidth,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        bodyPadding: `${bodyStyle.paddingTop} ${bodyStyle.paddingRight} ${bodyStyle.paddingBottom} ${bodyStyle.paddingLeft}`,
        bodyDisplay: bodyStyle.display,
        topbarRect: {
          top: topbarRect.top,
          left: topbarRect.left,
          right: topbarRect.right,
          bottom: topbarRect.bottom,
          width: topbarRect.width,
          height: topbarRect.height,
        },
        heroRect: {
          top: heroRect.top,
          left: heroRect.left,
          right: heroRect.right,
          bottom: heroRect.bottom,
          width: heroRect.width,
          height: heroRect.height,
        },
        cdBottom: cdRect.bottom,
        heroContain: getComputedStyle(hero).contain,
        bgFilter: bgStyle.filter,
        imgObjectFit: imgStyle.objectFit,
        scrimZIndex: scrimStyle.zIndex,
        photoSections,
        sharedFixedBgAttachment,
        sectionBgImgCount,
      };
    });

    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
    expect(metrics.bodyPadding).toBe("0px 0px 0px 0px");
    expect(metrics.bodyDisplay).toBe("block");
    expect(metrics.topbarRect.top).toBe(0);
    expect(metrics.topbarRect.left).toBe(0);
    expect(
      Math.abs(metrics.topbarRect.right - metrics.clientWidth),
    ).toBeLessThanOrEqual(1);
    expect(metrics.heroRect.left).toBe(0);
    expect(
      Math.abs(metrics.heroRect.right - metrics.clientWidth),
    ).toBeLessThanOrEqual(1);
    expect(metrics.cdBottom).toBeLessThanOrEqual(metrics.innerHeight + 1);
    expect(metrics.heroContain).toBe("layout paint");
    expect(metrics.imgObjectFit).toBe("contain");
    expect(metrics.bgFilter).toContain("blur(22px)");
    expect(metrics.scrimZIndex).toBe("2");
    expect(metrics.sectionBgImgCount).toBe(0);

    const expectedAttachment = vp.width >= 1024 ? "fixed" : "scroll";
    expect(metrics.sharedFixedBgAttachment).toBe(expectedAttachment);
    expect(metrics.photoSections).toHaveLength(4);
    for (const sec of metrics.photoSections) {
      expect(sec).not.toBeNull();
      expect(sec!.backgroundImage).toContain("url(");
      expect(sec!.backgroundSize).toBe("cover");
      expect(sec!.backgroundRepeat).toBe("no-repeat");
      expect(sec!.backgroundAttachment).toBe(expectedAttachment);
      if (vp.width >= 1024) {
        expect(sec!.contain).toBe("none");
      }
    }
  }
});

test("hero editorial showcase renders without tablet bezel or card overlap on 1280x720 and 1440x900", async ({
  page,
}) => {
  type Box = { x: number; y: number; width: number; height: number };
  const overlaps = (a: Box, b: Box) =>
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y;

  for (const vp of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto("/", { waitUntil: "networkidle" });

    const mainCard = page.locator('[data-hero-card="main"]');
    const airmailCard = page.locator('[data-hero-card="airmail"]');
    const scrapbookCard = page.locator('[data-hero-card="scrapbook"]');
    const heroTitle = page.locator("[data-hero-title]");
    const heroCta = page.locator("[data-hero-cta]");

    await expect(mainCard).toBeVisible();
    await expect(airmailCard).toBeVisible();
    await expect(scrapbookCard).toBeVisible();
    await expect(heroTitle).toHaveText("The Wedding Times");
    await expect(heroCta).toContainText("Lihat di Katalog");

    const mainClass = await mainCard.getAttribute("class");
    expect(mainClass).not.toContain("rounded-[2.2rem]");
    expect(mainClass).not.toContain("border-[7px]");

    const mainBox = await mainCard.boundingBox();
    const airmailBox = await airmailCard.boundingBox();
    const scrapbookBox = await scrapbookCard.boundingBox();
    const titleBox = await heroTitle.boundingBox();
    const ctaBox = await heroCta.boundingBox();

    expect(mainBox).not.toBeNull();
    expect(airmailBox).not.toBeNull();
    expect(scrapbookBox).not.toBeNull();
    expect(titleBox).not.toBeNull();
    expect(ctaBox).not.toBeNull();

    expect(overlaps(titleBox!, airmailBox!)).toBe(false);
    expect(overlaps(titleBox!, scrapbookBox!)).toBe(false);
    expect(overlaps(ctaBox!, airmailBox!)).toBe(false);
    expect(overlaps(ctaBox!, scrapbookBox!)).toBe(false);
    expect(overlaps(mainBox!, airmailBox!)).toBe(false);
    expect(overlaps(mainBox!, scrapbookBox!)).toBe(false);
  }
});

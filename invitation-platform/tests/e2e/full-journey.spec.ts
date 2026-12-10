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
  const guestDisplayName = "Budi Santoso";
  const rsvpMessage = `Selamat menempuh hidup baru! (${uniqueSuffix})`;

  // 1. Showcase -> verify all 6 template thumbnails load cleanly, then click Live Demo `the-wedding-times`
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Undangan Pernikahan Digital/i }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/splend\.id/);
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
    "content",
    "splend.id",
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
    page.getByRole("link", { name: /Lanjutkan dengan Google/i }),
  ).toBeVisible();

  await page.getByRole("tab", { name: "Daftar" }).click();
  await page.locator("#register-name").fill("Andi & Siti");
  await page.locator("#register-email").fill(testEmail);
  await page.locator("#register-password").fill("PasswordE2E123!");
  await page.locator("#register-confirm-password").fill("PasswordE2E123!");
  await page.getByRole("button", { name: "Kirim Kode Verifikasi" }).click();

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

  // 4. Dashboard: create draft invitation with the selected template
  await expect(page).toHaveURL(/\/dashboard\?template=the-wedding-times/);
  await expect(page.locator('form[data-hydrated="true"]')).toBeVisible();
  await page.locator("#create-slug").fill(testSlug);
  await page.getByRole("button", { name: "Buat & Buka Editor" }).click();

  await expect(page).toHaveURL(/\/dashboard\/invitations\/[^/]+\/edit$/);
  await page.waitForLoadState("load");
  const editUrl = page.url();
  const invitationIdMatch = editUrl.match(/\/dashboard\/invitations\/([^/]+)\/edit$/);
  expect(invitationIdMatch?.[1]).toBeTruthy();
  const invitationId = invitationIdMatch![1];

  // 5. Edit couple info, upload 1 image (WebP -> R2), verify Live Preview updates, and save
  await page.getByRole("button", { name: "Mempelai", exact: true }).click();
  const brideCard = page
    .locator("div.rounded-xl", { hasText: "Mempelai Wanita" })
    .first();
  const brideNickInput = brideCard.locator('input[maxlength="40"]');
  await brideNickInput.fill(customBrideNick);

  // Verify Live Preview reflects the edited bride nickname
  const previewFrame = page.frameLocator('iframe[title="Live Preview Undangan"]');
  await expect(previewFrame.locator("#cover-couple-name")).toContainText(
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
    page.getByText(/Foto berhasil dikompres ke WebP/i),
  ).toBeVisible();
  await expect(
    page.getByText(/File Tersimpan di Cloudflare R2 \(1\)/i),
  ).toBeVisible();

  await page.getByRole("button", { name: "Simpan Perubahan" }).click();
  await expect(
    page.getByText("Perubahan undangan berhasil disimpan."),
  ).toBeVisible();

  // 6. Activate 6-month plan -> MockPaymentAdapter checkout -> Simulate PAID -> Published
  await page.getByRole("button", { name: "Aktifkan & Bayar" }).click();
  await expect(
    page.getByRole("heading", { name: "Aktifkan Undangan splend.id" }),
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

  // 7. Open public invitation `/u/[slug]?to=Budi+Santoso` -> verify guest name -> submit RSVP
  await page.goto(`/u/${testSlug}?to=Budi+Santoso`);
  await page.waitForLoadState("load");
  await expect(page.locator("#guest-name")).toHaveText(guestDisplayName);
  await expect(page.locator("#cover-couple-name")).toContainText(customBrideNick);

  await page.locator("#btn-open-invitation").click();
  await expect(page.locator("#main-app")).not.toHaveClass(/hidden/);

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

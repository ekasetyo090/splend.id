/* global console, fetch, setTimeout, clearTimeout, document */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { chromium } from "@playwright/test";
import {
  restoreE2eDevVars,
  setupE2eDevVars,
} from "../tests/e2e/dev-vars-guard.mjs";

const rootDir = path.resolve(import.meta.dirname, "..");
const outputDir = path.join(rootDir, "marketing-assets");
const port = process.env.MARKETING_PORT || "4325";
const baseUrl = `http://localhost:${port}`;
const wranglerBin = path.join(rootDir, "node_modules/wrangler/bin/wrangler.js");
const astroBin = path.join(rootDir, "node_modules/astro/bin/astro.mjs");

const TEMP_PARTNER_USER_ID = "mkt-partner-demo-user";
const TEMP_PARTNER_INV_ID = "mkt-partner-demo-inv";
const TEMP_PARTNER_SLUG = "mkt-lookbook-cobrand";

const HIDE_DEMO_CHROME_CSS = `
  astro-dev-toolbar,
  div[style*="z-index:200000"],
  div[style*="z-index: 200000"] {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
`;

const FORBIDDEN_COPY_TERMS = [
  "cloudflare",
  "workers",
  "d1",
  "r2",
  "tripay",
  "turnstile",
  "webp",
  "vogue",
];

function runSyncOrThrow(args, label) {
  const result = spawnSync(process.execPath, args, {
    cwd: rootDir,
    stdio: "inherit",
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
    },
  });
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status ?? "unknown"}`);
  }
}

function buildCobrandSampleInvitationData() {
  return {
    meta: {
      title: "The Lookbook | Hana & Fajar",
      openingQuote:
        "Dan segala sesuatu Kami ciptakan berpasang-pasangan supaya kamu mengingat kebesaran Allah. (QS. Adz-Dzariyat: 49)",
    },
    couple: {
      groom: {
        fullName: "Fajar Pratama Putra",
        nickName: "Fajar",
        parentsInfo: "Putra dari Bp. Rahmat Hidayat & Ibu Lina Marlina",
        instagram: "@fajarpratama",
      },
      bride: {
        fullName: "Hana Salsabila",
        nickName: "Hana",
        parentsInfo: "Putri dari Bp. Gunawan Wibowo & Ibu Dewi Kartika",
        instagram: "@hanasalsabila",
      },
    },
    events: [
      {
        title: "Akad Nikah",
        dateIso: "2027-11-07",
        startTime: "08:00 WIB",
        endTime: "10:00 WIB",
        venueName: "Masjid Gedhe Kauman",
        address: "Alun-Alun Keraton, Ngupasan, Kota Yogyakarta",
        mapsUrl: "https://maps.google.com/?q=Masjid+Gedhe+Kauman+Yogyakarta",
      },
      {
        title: "Resepsi Pernikahan",
        dateIso: "2027-11-07",
        startTime: "11:00 WIB",
        endTime: "14:00 WIB",
        venueName: "Pendopo Royal Ambarrukmo",
        address: "Jl. Laksda Adisucipto No. 81, Sleman, Yogyakarta",
        mapsUrl: "https://maps.google.com/?q=Royal+Ambarrukmo+Yogyakarta",
      },
    ],
    gallery: [],
    stories: [
      {
        year: "2023",
        title: "Pertama Bertemu",
        description:
          "Pertama kali bertemu di acara komunitas kreatif. Dari obrolan singkat tentang buku dan kopi, kami mulai sering bertukar cerita.",
      },
      {
        year: "2025",
        title: "Langkah Serius",
        description:
          "Setelah melalui berbagai cerita suka dan duka, kami memutuskan untuk melangkah lebih serius dengan restu kedua keluarga.",
      },
      {
        year: "2027",
        title: "Hari Bahagia",
        description:
          "Hari di mana kami resmi mengikat janji suci untuk memulai babak baru kehidupan bersama selamanya.",
      },
    ],
    gifts: {
      enabled: true,
      accounts: [
        {
          bankOrWallet: "BCA",
          accountNumber: "8899001122",
          accountHolder: "Hana Salsabila",
        },
      ],
      shippingAddress: "Jl. Kaliurang KM 6.5 No. 12, Sleman, Yogyakarta",
    },
    settings: {
      themePreset: "classic",
      themeMode: "light",
      rsvpEnabled: true,
      showWishes: true,
    },
  };
}

function escapeSqlString(value) {
  return value.replace(/'/g, "''");
}

function executeSqlStatements(sqlContent, label) {
  const tmpSqlPath = path.join(
    os.tmpdir(),
    `dearcupid-mkt-${Date.now()}-${Math.random().toString(36).slice(2)}.sql`,
  );
  fs.writeFileSync(tmpSqlPath, sqlContent, "utf8");
  try {
    runSyncOrThrow(
      [wranglerBin, "d1", "execute", "DB", "--local", "--file", tmpSqlPath, "-y"],
      label,
    );
  } finally {
    if (fs.existsSync(tmpSqlPath)) {
      fs.unlinkSync(tmpSqlPath);
    }
  }
}

function setupTemporaryCobrandData() {
  const nowIso = new Date().toISOString();
  const dataJson = escapeSqlString(JSON.stringify(buildCobrandSampleInvitationData()));
  const sql = [
    `DELETE FROM invitations WHERE id = '${TEMP_PARTNER_INV_ID}';`,
    `DELETE FROM users WHERE id = '${TEMP_PARTNER_USER_ID}';`,
    `INSERT INTO users (id, email, name, role, auth_provider, partner_name, partner_url, created_at, updated_at) VALUES ('${TEMP_PARTNER_USER_ID}', 'mkt-partner-demo@example.com', 'Atelier Rina', 'client', 'email_password', 'Atelier Rina & Co.', 'https://instagram.com/atelierrina', '${nowIso}', '${nowIso}');`,
    `INSERT INTO invitations (id, user_id, template_id, plan_id, slug, status, data_json, published_at, expires_at, created_at, updated_at) VALUES ('${TEMP_PARTNER_INV_ID}', '${TEMP_PARTNER_USER_ID}', 'full-foto', 'plan-12m', '${TEMP_PARTNER_SLUG}', 'published', '${dataJson}', '${nowIso}', '2028-12-31T23:59:59.000Z', '${nowIso}', '${nowIso}');`,
  ].join("\n");
  executeSqlStatements(sql, "Insert temporary co-branding showcase record");
}

function cleanupTemporaryCobrandData() {
  const sql = [
    `DELETE FROM invitations WHERE id = '${TEMP_PARTNER_INV_ID}';`,
    `DELETE FROM users WHERE id = '${TEMP_PARTNER_USER_ID}';`,
  ].join("\n");
  try {
    executeSqlStatements(sql, "Cleanup temporary co-branding showcase record");
  } catch (err) {
    console.warn("Warning: failed to cleanup temporary co-branding row:", err);
  }
}

async function waitForServer(url, timeoutMs = 90_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status === 404) {
        return;
      }
    } catch {
      // Server still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  throw new Error(`Timed out waiting for local server at ${url}`);
}

async function stopServerProcess(server) {
  if (!server || server.killed || server.exitCode !== null) {
    return;
  }
  if (process.platform === "win32" && server.pid) {
    spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    server.kill("SIGTERM");
  }
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 4_000);
    server.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function waitForPageMediaAndFonts(page) {
  await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => {});
  await page.evaluate(async () => {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch {
      // Ignore font wait issues
    }
    const imgs = Array.from(document.images);
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
          setTimeout(resolve, 4000);
        });
      }),
    );
  });
  await page.waitForTimeout(350);
}

async function captureTemplateScreens(browser, tempDir) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });

  const captured = {};

  try {
    const coverTemplates = [
      { key: "theWeddingTimesCover", slug: "the-wedding-times" },
      { key: "fullFotoCover", slug: "full-foto" },
      { key: "airmailCover", slug: "airmail-to-forever" },
      { key: "boardingPassCover", slug: "boarding-pass" },
      { key: "instaweddingCover", slug: "instawedding" },
      { key: "scrapbookCover", slug: "scrapbook-v2" },
    ];

    for (const item of coverTemplates) {
      const page = await context.newPage();
      try {
        await page.goto(`${baseUrl}/demo/${item.slug}`, {
          waitUntil: "domcontentloaded",
          timeout: 30_000,
        });
        await page.addStyleTag({ content: HIDE_DEMO_CHROME_CSS });
        await waitForPageMediaAndFonts(page);

        const coverPath = path.join(tempDir, `${item.slug}-cover.png`);
        await page.screenshot({ path: coverPath, type: "png" });
        captured[item.key] = coverPath;

        if (item.slug === "the-wedding-times") {
          const btnOpen = page.locator("#btn-open-invitation");
          if (await btnOpen.count()) {
            await btnOpen.click();
            await page.waitForSelector("#cover-overlay.hidden", {
              state: "attached",
              timeout: 5_000,
            });
            await waitForPageMediaAndFonts(page);
            const openPath = path.join(tempDir, `${item.slug}-open.png`);
            await page.screenshot({ path: openPath, type: "png" });
            captured.theWeddingTimesOpen = openPath;
          }
        }
      } finally {
        await page.close();
      }
    }

    // Capture real Co-Branding Footer from live /u/<slug> route
    const cobrandPage = await context.newPage();
    try {
      await cobrandPage.goto(`${baseUrl}/u/${TEMP_PARTNER_SLUG}`, {
        waitUntil: "domcontentloaded",
        timeout: 30_000,
      });
      await cobrandPage.addStyleTag({ content: HIDE_DEMO_CHROME_CSS });
      await waitForPageMediaAndFonts(cobrandPage);

      const btnOpen = cobrandPage.locator("#btn-open-invitation");
      if (await btnOpen.count()) {
        await btnOpen.click();
        await cobrandPage.waitForSelector("#cover-overlay.hidden", {
          state: "attached",
          timeout: 5_000,
        });
      }
      await waitForPageMediaAndFonts(cobrandPage);

      const creditFooter = cobrandPage.locator("#credit-branding");
      await creditFooter.scrollIntoViewIfNeeded();
      await cobrandPage.waitForTimeout(300);

      const cobrandFooterPath = path.join(tempDir, "full-foto-cobrand-footer.png");
      await creditFooter.screenshot({ path: cobrandFooterPath, type: "png" });
      captured.fullFotoCobrandFooter = cobrandFooterPath;
    } finally {
      await cobrandPage.close();
    }
  } finally {
    await context.close();
  }

  return captured;
}

function toDataUri(filePath) {
  const base64 = fs.readFileSync(filePath).toString("base64");
  return `data:image/png;base64,${base64}`;
}

const POSTER_FONTS_LINK =
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Playfair+Display:ital,wght@0,600;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" />';

function sharedPosterStyles() {
  return `
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #FAF7F2;
      color: #1A1816;
      font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }

    .poster-canvas {
      position: relative;
      width: 100%;
      height: 100%;
      background:
        radial-gradient(circle at 50% 8%, rgba(181, 147, 91, 0.12), transparent 55%),
        radial-gradient(circle at 85% 88%, rgba(181, 147, 91, 0.08), transparent 45%),
        linear-gradient(180deg, #FDFBF7 0%, #FAF7F2 55%, #F5EFE5 100%);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 52px 54px;
    }

    .editorial-frame {
      position: absolute;
      inset: 26px;
      border: 1px solid #E6DDD0;
      pointer-events: none;
    }

    .editorial-frame::before,
    .editorial-frame::after {
      content: "";
      position: absolute;
      width: 14px;
      height: 14px;
      border-color: #B5935B;
      border-style: solid;
    }

    .editorial-frame::before {
      top: -1px;
      left: -1px;
      border-width: 2px 0 0 2px;
    }

    .editorial-frame::after {
      bottom: -1px;
      right: -1px;
      border-width: 0 2px 2px 0;
    }

    .serif-display {
      font-family: "Cormorant Garamond", "Playfair Display", Georgia, serif;
    }

    .eyebrow {
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.26em;
      text-transform: uppercase;
      color: #9E7B42;
    }

    .gold-rule {
      width: 56px;
      height: 1.5px;
      background: linear-gradient(90deg, transparent, #B5935B, transparent);
      margin: 12px auto;
    }

    .footer-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      background: #1A1816;
      color: #FAF7F2;
      border: 1.5px solid #B5935B;
      border-radius: 999px;
      padding: 18px 36px;
      font-size: 19px;
      font-weight: 500;
      letter-spacing: 0.015em;
      box-shadow: 0 18px 36px -14px rgba(26, 24, 22, 0.35);
      white-space: nowrap;
    }

    .footer-pill .dot {
      color: #B5935B;
      font-weight: 700;
    }

    .footer-pill strong {
      color: #E7CFA2;
      font-weight: 700;
    }
  `;
}

function buildPoster1Html(images) {
  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    ${POSTER_FONTS_LINK}
    <style>
      ${sharedPosterStyles()}

      .poster-1-header {
        text-align: center;
        max-width: 880px;
        z-index: 2;
      }

      .poster-1-title {
        font-size: 66px;
        font-weight: 600;
        line-height: 1.04;
        letter-spacing: -0.015em;
        color: #1A1816;
      }

      .poster-1-title em {
        font-style: italic;
        color: #9E7B42;
        font-weight: 600;
      }

      .poster-1-sub {
        margin-top: 12px;
        font-size: 19px;
        color: #6B6257;
        font-weight: 400;
        letter-spacing: 0.01em;
      }

      .stage-row {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 30px;
        z-index: 2;
      }

      .side-showcase {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }

      .side-card {
        width: 242px;
        background: #FFFFFF;
        border: 1px solid #E6DDD0;
        border-radius: 26px;
        padding: 9px;
        box-shadow: 0 24px 48px -20px rgba(26, 24, 22, 0.22);
      }

      .side-screen {
        width: 100%;
        aspect-ratio: 390 / 844;
        border-radius: 18px;
        overflow: hidden;
        border: 1px solid #E6DDD0;
        background: #FAF7F2;
      }

      .side-screen img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: top center;
        display: block;
      }

      .hero-showcase {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }

      .phone-bezel {
        position: relative;
        width: 356px;
        background: linear-gradient(145deg, #2A2623 0%, #1A1816 55%, #11100E 100%);
        border: 2px solid #B5935B;
        border-radius: 44px;
        padding: 12px;
        box-shadow:
          0 36px 70px -22px rgba(26, 24, 22, 0.42),
          0 12px 24px -10px rgba(158, 123, 66, 0.25);
      }

      .phone-speaker {
        width: 68px;
        height: 5px;
        border-radius: 999px;
        background: rgba(250, 247, 242, 0.22);
        margin: 0 auto 8px;
      }

      .phone-screen {
        width: 100%;
        aspect-ratio: 390 / 844;
        border-radius: 32px;
        overflow: hidden;
        background: #FFFFFF;
      }

      .phone-screen img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: top center;
        display: block;
      }

      .template-tag {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 6px 16px;
        border-radius: 999px;
        background: #FFFFFF;
        border: 1px solid #E6DDD0;
        font-size: 13px;
        font-weight: 600;
        color: #1A1816;
        letter-spacing: 0.03em;
      }

      .template-tag--hero {
        border-color: #B5935B;
        background: #FDFBF7;
        color: #9E7B42;
      }
    </style>
  </head>
  <body>
    <main class="poster-canvas">
      <div class="editorial-frame"></div>

      <header class="poster-1-header" data-text-block data-no-overlap data-check-clip>
        <p class="eyebrow">DEAR CUPID • EDITORIAL EDITION</p>
        <div class="gold-rule"></div>
        <h1 class="serif-display poster-1-title">
          Undangan Digital<br /><em>Berkelas Majalah</em>
        </h1>
        <p class="poster-1-sub">
          Tampilan nyata koleksi eksklusif · Kirim tamu personal via WhatsApp
        </p>
      </header>

      <section class="stage-row">
        <div class="side-showcase" data-media-block data-no-overlap>
          <div class="side-card">
            <div class="side-screen">
              <img src="${images.fullFotoCover}" alt="The Lookbook" />
            </div>
          </div>
          <span class="template-tag">The Lookbook</span>
        </div>

        <div class="hero-showcase" data-media-block data-no-overlap>
          <div class="phone-bezel">
            <div class="phone-speaker"></div>
            <div class="phone-screen">
              <img src="${images.theWeddingTimesOpen}" alt="The Wedding Times" />
            </div>
          </div>
          <span class="template-tag template-tag--hero">The Wedding Times</span>
        </div>

        <div class="side-showcase" data-media-block data-no-overlap>
          <div class="side-card">
            <div class="side-screen">
              <img src="${images.airmailCover}" alt="Airmail to Forever" />
            </div>
          </div>
          <span class="template-tag">Airmail to Forever</span>
        </div>
      </section>

      <footer class="footer-pill" data-text-block data-no-overlap data-check-clip>
        <span>Coba Gratis Dulu</span>
        <span class="dot">·</span>
        <span>Promo Launching Mulai <strong>Rp 99.000</strong></span>
        <span class="dot">·</span>
        <strong>dearcupid.my.id</strong>
      </footer>
    </main>
  </body>
</html>`;
}

function buildPoster2Html(images) {
  const templates = [
    {
      name: "The Wedding Times",
      category: "Editorial Klasik",
      src: images.theWeddingTimesOpen,
    },
    {
      name: "The Lookbook",
      category: "Editorial Modern",
      src: images.fullFotoCover,
    },
    {
      name: "Airmail to Forever",
      category: "Vintage Pos Udara",
      src: images.airmailCover,
    },
    {
      name: "Boarding Pass",
      category: "Kreatif Tiket",
      src: images.boardingPassCover,
    },
    {
      name: "Instawedding",
      category: "Feed Modern",
      src: images.instaweddingCover,
    },
    {
      name: "Scrapbook v2",
      category: "Kolase Hangat",
      src: images.scrapbookCover,
    },
  ];

  const cardsHtml = templates
    .map(
      (item) => `
        <article class="collection-card" data-media-block data-no-overlap>
          <div class="collection-screen">
            <img src="${item.src}" alt="${item.name}" />
          </div>
          <div class="collection-meta" data-check-clip>
            <h2 class="serif-display collection-name">${item.name}</h2>
            <p class="collection-cat">${item.category}</p>
          </div>
        </article>
      `,
    )
    .join("\n");

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    ${POSTER_FONTS_LINK}
    <style>
      ${sharedPosterStyles()}

      .poster-canvas {
        padding: 58px 54px;
      }

      .story-header {
        text-align: center;
        z-index: 2;
      }

      .brand-wordmark {
        font-size: 54px;
        font-weight: 600;
        letter-spacing: -0.02em;
        color: #1A1816;
        line-height: 1;
      }

      .brand-wordmark span {
        color: #B5935B;
      }

      .story-eyebrow {
        margin-top: 14px;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: 0.25em;
        color: #9E7B42;
        text-transform: uppercase;
      }

      .story-sub {
        margin-top: 10px;
        font-size: 18px;
        color: #6B6257;
      }

      .collection-grid {
        width: 100%;
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 28px;
        z-index: 2;
      }

      .collection-card {
        background: #FFFFFF;
        border: 1px solid #E6DDD0;
        border-radius: 24px;
        padding: 13px 13px 16px;
        box-shadow: 0 20px 40px -22px rgba(26, 24, 22, 0.22);
        display: flex;
        flex-direction: column;
        align-items: center;
      }

      .collection-screen {
        width: 100%;
        aspect-ratio: 390 / 844;
        border-radius: 16px;
        overflow: hidden;
        border: 1px solid #E6DDD0;
        background: #FAF7F2;
      }

      .collection-screen img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: top center;
        display: block;
      }

      .collection-meta {
        margin-top: 12px;
        text-align: center;
        width: 100%;
      }

      .collection-name {
        font-size: 25px;
        font-weight: 700;
        color: #1A1816;
        line-height: 1.15;
      }

      .collection-cat {
        margin-top: 3px;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: #9E7B42;
      }

      .story-footer {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        z-index: 2;
      }

      .story-footer-pill {
        padding: 18px 34px;
        font-size: 18px;
      }
    </style>
  </head>
  <body>
    <main class="poster-canvas">
      <div class="editorial-frame"></div>

      <header class="story-header" data-text-block data-no-overlap data-check-clip>
        <div class="serif-display brand-wordmark">Dear <span>Cupid</span></div>
        <div class="gold-rule"></div>
        <p class="story-eyebrow">6 KOLEKSI DESAIN EDITORIAL</p>
        <p class="story-sub">
          Tampilan nyata seluruh template undangan siap pakai
        </p>
      </header>

      <section class="collection-grid">
        ${cardsHtml}
      </section>

      <footer class="story-footer" data-text-block data-no-overlap data-check-clip>
        <div class="footer-pill story-footer-pill">
          <span>12 Pilihan Tema Warna (Terang &amp; Gelap)</span>
          <span class="dot">·</span>
          <span>Ganti Tema 1 Klik</span>
          <span class="dot">·</span>
          <strong>dearcupid.my.id</strong>
        </div>
      </footer>
    </main>
  </body>
</html>`;
}

function buildPoster3Html(images) {
  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    ${POSTER_FONTS_LINK}
    <style>
      ${sharedPosterStyles()}

      .poster-canvas {
        padding: 48px 54px;
      }

      .partner-header {
        text-align: center;
        max-width: 900px;
        padding: 4px 12px 6px;
        z-index: 2;
      }

      .partner-title {
        font-size: 58px;
        font-weight: 600;
        line-height: 1.12;
        letter-spacing: -0.015em;
        color: #1A1816;
      }

      .partner-title em {
        font-style: italic;
        color: #9E7B42;
      }

      .partner-split {
        width: 100%;
        display: grid;
        grid-template-columns: 356px 1fr;
        gap: 36px;
        align-items: center;
        z-index: 2;
      }

      .partner-phone-col {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }

      .partner-phone-bezel {
        width: 356px;
        background: linear-gradient(145deg, #2A2623 0%, #1A1816 55%, #11100E 100%);
        border: 2px solid #B5935B;
        border-radius: 44px;
        padding: 11px;
        box-shadow: 0 32px 64px -22px rgba(26, 24, 22, 0.38);
      }

      .partner-phone-speaker {
        width: 64px;
        height: 5px;
        border-radius: 999px;
        background: rgba(250, 247, 242, 0.22);
        margin: 0 auto 7px;
      }

      .partner-phone-screen {
        width: 100%;
        aspect-ratio: 390 / 844;
        border-radius: 32px;
        overflow: hidden;
        background: #FFFFFF;
      }

      .partner-phone-screen img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: top center;
        display: block;
      }

      .lookbook-caption {
        font-size: 13px;
        font-weight: 600;
        color: #6B6257;
        letter-spacing: 0.04em;
      }

      .partner-info-col {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .cobrand-spotlight {
        background: #FFFFFF;
        border: 1.5px solid #B5935B;
        border-radius: 20px;
        padding: 14px 16px 16px;
        box-shadow: 0 20px 44px -20px rgba(158, 123, 66, 0.32);
      }

      .spotlight-label {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.18em;
        text-transform: uppercase;
        color: #9E7B42;
        margin-bottom: 10px;
        text-align: center;
      }

      .cobrand-shot-wrap {
        border-radius: 12px;
        overflow: hidden;
        border: 1px solid #E6DDD0;
        background: #FAF7F2;
      }

      .cobrand-shot-wrap img {
        width: 100%;
        height: auto;
        display: block;
      }

      .value-list {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .value-card {
        display: flex;
        align-items: flex-start;
        gap: 14px;
        background: rgba(255, 255, 255, 0.88);
        border: 1px solid #E6DDD0;
        border-radius: 16px;
        padding: 14px 18px;
      }

      .value-num {
        flex-shrink: 0;
        width: 34px;
        height: 34px;
        border-radius: 999px;
        background: #FAF7F2;
        border: 1px solid #B5935B;
        color: #9E7B42;
        font-family: "Cormorant Garamond", Georgia, serif;
        font-size: 17px;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .value-body h3 {
        font-size: 17px;
        font-weight: 700;
        color: #1A1816;
        line-height: 1.25;
      }

      .value-body p {
        margin-top: 3px;
        font-size: 13.5px;
        color: #6B6257;
        line-height: 1.35;
      }
    </style>
  </head>
  <body>
    <main class="poster-canvas">
      <div class="editorial-frame"></div>

      <header class="partner-header" data-text-block data-no-overlap data-check-clip>
        <p class="eyebrow">PROGRAM KEMITRAAN CO-BRANDING</p>
        <div class="gold-rule"></div>
        <h1 class="serif-display partner-title">
          Tingkatkan Nilai Paket<br /><em>WO &amp; Studio Anda</em>
        </h1>
      </header>

      <section class="partner-split">
        <div class="partner-phone-col" data-media-block data-no-overlap>
          <div class="partner-phone-bezel">
            <div class="partner-phone-speaker"></div>
            <div class="partner-phone-screen">
              <img src="${images.fullFotoCover}" alt="The Lookbook" />
            </div>
          </div>
          <span class="lookbook-caption">The Lookbook · Tampilan Nyata Undangan</span>
        </div>

        <div class="partner-info-col">
          <div class="cobrand-spotlight" data-media-block data-no-overlap data-check-clip>
            <p class="spotlight-label">TAMPILAN NYATA FOOTER CO-BRANDING</p>
            <div class="cobrand-shot-wrap">
              <img
                src="${images.fullFotoCobrandFooter}"
                alt="Footer Co-Branding Partner"
              />
            </div>
          </div>

          <div class="value-list">
            <article class="value-card" data-text-block data-no-overlap data-check-clip>
              <div class="value-num">01</div>
              <div class="value-body">
                <h3>Nama Brand Anda di Footer Undangan</h3>
                <p>Tampil elegan sebagai persembahan resmi studio atau WO Anda.</p>
              </div>
            </article>

            <article class="value-card" data-text-block data-no-overlap data-check-clip>
              <div class="value-num">02</div>
              <div class="value-body">
                <h3>Harga Khusus Mitra Diskon 35%–50%</h3>
                <p>Margin sehat untuk paket prewedding, dokumentasi, maupun WO.</p>
              </div>
            </article>

            <article class="value-card" data-text-block data-no-overlap data-check-clip>
              <div class="value-num">03</div>
              <div class="value-body">
                <h3>Kelola Banyak Klien di 1 Dashboard</h3>
                <p>Pantau draft, revisi, buku tamu, dan status tayang sekaligus.</p>
              </div>
            </article>
          </div>
        </div>
      </section>

      <footer class="footer-pill" data-text-block data-no-overlap data-check-clip>
        <span>Daftar Mitra Sekarang</span>
        <span class="dot">·</span>
        <strong>dearcupid.my.id</strong>
      </footer>
    </main>
  </body>
</html>`;
}

function assertPosterCopyClean(html, name) {
  const textOnly = html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g, "")
    .replace(/<[^>]+>/g, " ")
    .toLowerCase();

  for (const term of FORBIDDEN_COPY_TERMS) {
    const pattern = new RegExp(`\\b${term}\\b`, "i");
    if (pattern.test(textOnly)) {
      throw new Error(
        `Forbidden marketing copy term "${term}" detected in ${name}`,
      );
    }
  }
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 24) {
    throw new Error(`Invalid PNG file (too small): ${filePath}`);
  }
  const pngSignature = "89504e470d0a1a0a";
  if (buf.subarray(0, 8).toString("hex") !== pngSignature) {
    throw new Error(`File is not a valid PNG: ${filePath}`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height, bytes: buf.length };
}

async function renderAndVerifyPoster(browser, { name, width, height, html, outputPath }) {
  assertPosterCopyClean(html, name);

  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });

  try {
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    await page.evaluate(async () => {
      await Promise.allSettled([
        document.fonts.load('600 58px "Cormorant Garamond"'),
        document.fonts.load('italic 600 58px "Cormorant Garamond"'),
        document.fonts.load('700 25px "Cormorant Garamond"'),
        document.fonts.load('400 18px "Plus Jakarta Sans"'),
        document.fonts.load('600 18px "Plus Jakarta Sans"'),
        document.fonts.load('700 18px "Plus Jakarta Sans"'),
      ]);
    });
    await waitForPageMediaAndFonts(page);

    const layoutCheck = await page.evaluate(
      ({ expectedWidth, expectedHeight }) => {
        const errors = [];
        const doc = document.documentElement;
        if (doc.scrollWidth > expectedWidth) {
          errors.push(`Horizontal overflow: ${doc.scrollWidth} > ${expectedWidth}`);
        }
        if (doc.scrollHeight > expectedHeight) {
          errors.push(`Vertical overflow: ${doc.scrollHeight} > ${expectedHeight}`);
        }

        const blocks = Array.from(document.querySelectorAll("[data-no-overlap]"));
        const rects = blocks.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            tag: el.tagName.toLowerCase(),
            cls: el.className,
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
          };
        });

        for (const r of rects) {
          if (
            r.left < -1 ||
            r.top < -1 ||
            r.right > expectedWidth + 1 ||
            r.bottom > expectedHeight + 1
          ) {
            errors.push(
              `Element (${r.tag}.${r.cls}) outside canvas bounds: [${r.left.toFixed(1)}, ${r.top.toFixed(1)}, ${r.right.toFixed(1)}, ${r.bottom.toFixed(1)}]`,
            );
          }
        }

        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i];
            const b = rects[j];
            const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (overlapX > 2 && overlapY > 2) {
              errors.push(
                `Overlap between (${a.tag}.${a.cls}) and (${b.tag}.${b.cls}) by ${overlapX.toFixed(1)}x${overlapY.toFixed(1)}px`,
              );
            }
          }
        }

        const clipTargets = Array.from(document.querySelectorAll("[data-check-clip]"));
        for (const el of clipTargets) {
          if (el.scrollHeight > el.clientHeight + 2) {
            errors.push(
              `Vertical text clip on (${el.tagName.toLowerCase()}.${el.className}): ${el.scrollHeight} > ${el.clientHeight}`,
            );
          }
          if (el.scrollWidth > el.clientWidth + 2) {
            errors.push(
              `Horizontal text clip on (${el.tagName.toLowerCase()}.${el.className}): ${el.scrollWidth} > ${el.clientWidth}`,
            );
          }
        }

        return errors;
      },
      { expectedWidth: width, expectedHeight: height },
    );

    if (layoutCheck.length > 0) {
      throw new Error(
        `Layout verification failed for ${name}:\n- ${layoutCheck.join("\n- ")}`,
      );
    }

    await page.screenshot({ path: outputPath, type: "png" });
  } finally {
    await page.close();
  }

  const meta = readPngDimensions(outputPath);
  if (meta.width !== width || meta.height !== height || meta.bytes <= 0) {
    throw new Error(
      `Dimension verification failed for ${name}: got ${meta.width}x${meta.height} (${meta.bytes} bytes), expected ${width}x${height}`,
    );
  }

  return meta;
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dearcupid-mkt-shots-"));
  let server = null;
  let browser = null;

  const cleanupSync = () => {
    restoreE2eDevVars(rootDir);
  };

  process.on("exit", cleanupSync);
  const handleSignal = async (signal) => {
    await stopServerProcess(server);
    cleanupTemporaryCobrandData();
    cleanupSync();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.on("SIGINT", () => {
    void handleSignal("SIGINT");
  });
  process.on("SIGTERM", () => {
    void handleSignal("SIGTERM");
  });

  setupE2eDevVars(rootDir, port);

  try {
    runSyncOrThrow(
      [wranglerBin, "d1", "migrations", "apply", "DB", "--local", "-y"],
      "D1 local migrations",
    );
    runSyncOrThrow(
      [wranglerBin, "d1", "execute", "DB", "--local", "--file=./src/db/seed.sql", "-y"],
      "D1 local seed",
    );
    setupTemporaryCobrandData();

    server = spawn(
      process.execPath,
      [astroBin, "dev", "--port", port, "--host", "localhost", "--ignore-lock"],
      {
        cwd: rootDir,
        stdio: "inherit",
        env: {
          ...process.env,
          ASTRO_TELEMETRY_DISABLED: "1",
        },
      },
    );

    await waitForServer(`${baseUrl}/demo/the-wedding-times`);

    browser = await chromium.launch({ headless: true });

    console.log("Capturing real Playwright screenshots of Dear Cupid templates...");
    const rawPaths = await captureTemplateScreens(browser, tempDir);

    const images = Object.fromEntries(
      Object.entries(rawPaths).map(([k, v]) => [k, toDataUri(v)]),
    );

    const posters = [
      {
        name: "01-promo-launching-feed.png",
        width: 1080,
        height: 1350,
        html: buildPoster1Html(images),
      },
      {
        name: "02-showcase-collection-story.png",
        width: 1080,
        height: 1920,
        html: buildPoster2Html(images),
      },
      {
        name: "03-cobranding-partner-feed.png",
        width: 1080,
        height: 1350,
        html: buildPoster3Html(images),
      },
    ];

    const results = [];
    for (const poster of posters) {
      const outputPath = path.join(outputDir, poster.name);
      const meta = await renderAndVerifyPoster(browser, {
        ...poster,
        outputPath,
      });
      results.push({ name: poster.name, outputPath, ...meta });
    }

    console.log("\nGenerated & verified marketing assets:");
    for (const res of results) {
      console.log(
        `- ${res.name}: ${res.width}x${res.height} px (${(res.bytes / 1024).toFixed(1)} KB) -> ${res.outputPath}`,
      );
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    await stopServerProcess(server);
    cleanupTemporaryCobrandData();
    restoreE2eDevVars(rootDir);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("Failed to generate marketing assets:", err);
  process.exit(1);
});

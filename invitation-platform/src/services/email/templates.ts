import type { SendEmailInput } from "./types";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface RegistrationOtpEmailParams {
  to: string;
  userName: string;
  otpCode: string;
  expiresInMinutes?: number;
}

export function buildRegistrationOtpEmail(
  params: RegistrationOtpEmailParams,
): SendEmailInput {
  const expiresMinutes = params.expiresInMinutes ?? 10;
  const safeName = escapeHtml(params.userName);
  const safeOtpCode = escapeHtml(params.otpCode);

  return {
    to: params.to,
    subject: `${params.otpCode} — Kode Verifikasi Pendaftaran Dear Cupid`,
    text: [
      `Dear Cupid — Verifikasi Email Pendaftaran`,
      "",
      `Halo ${params.userName},`,
      "",
      `Terima kasih telah mendaftar di Dear Cupid.`,
      `Gunakan kode OTP 6 digit berikut untuk menyelesaikan pendaftaran akun Anda (berlaku selama ${expiresMinutes} menit):`,
      "",
      `Kode OTP: ${params.otpCode}`,
      "",
      `Jangan bagikan kode ini kepada siapa pun. Jika Anda tidak merasa mendaftar di Dear Cupid, abaikan email ini.`,
      "",
      `Dikirim otomatis oleh Dear Cupid (https://dearcupid.my.id)`,
    ].join("\n"),
    html: [
      `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e7e5e4;border-radius:12px;">`,
      `<p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#78716c;">Dear Cupid</p>`,
      `<h2 style="margin:0 0 12px;color:#1c1917;">Verifikasi Email Pendaftaran</h2>`,
      `<p style="margin:0 0 16px;color:#44403c;">Halo <strong>${safeName}</strong>, masukkan kode OTP 6 digit berikut untuk mengaktifkan akun <strong>Dear Cupid</strong> Anda:</p>`,
      `<div style="margin:0 0 18px;padding:16px;background:#FAF7F2;border:1px solid #E6DDD0;border-radius:8px;text-align:center;">`,
      `<span style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:0.28em;color:#1A1816;">${safeOtpCode}</span>`,
      `</div>`,
      `<p style="margin:0 0 12px;font-size:13px;color:#78716c;">Kode ini berlaku selama ${expiresMinutes} menit dan maksimal 5 kali percobaan. Jangan bagikan kode ini kepada siapa pun.</p>`,
      `<hr style="border:none;border-top:1px solid #e7e5e4;margin:16px 0;" />`,
      `<p style="margin:0;font-size:12px;color:#a8a29e;">Abaikan email ini jika Anda tidak mendaftar di <a href="https://dearcupid.my.id" style="color:#57534e;text-decoration:none;font-weight:600;">Dear Cupid</a>.</p>`,
      `</div>`,
    ].join(""),
  };
}

export interface PasswordResetEmailParams {
  to: string;
  userName: string;
  resetUrl: string;
  expiresInMinutes?: number;
}

export function buildPasswordResetEmail(
  params: PasswordResetEmailParams,
): SendEmailInput {
  const expiresMinutes = params.expiresInMinutes ?? 15;
  const safeName = escapeHtml(params.userName);
  const safeResetUrl = escapeHtml(params.resetUrl);

  return {
    to: params.to,
    subject: "Atur Ulang Password Akun Dear Cupid Anda",
    text: [
      `Dear Cupid — Permintaan Reset Password`,
      "",
      `Halo ${params.userName},`,
      "",
      `Kami menerima permintaan untuk mengatur ulang password akun Dear Cupid Anda.`,
      `Silakan buka tautan berikut untuk membuat password baru (berlaku selama ${expiresMinutes} menit):`,
      params.resetUrl,
      "",
      `Jika Anda tidak meminta reset password, abaikan email ini.`,
      "",
      `Dikirim otomatis oleh Dear Cupid (https://dearcupid.my.id)`,
    ].join("\n"),
    html: [
      `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e7e5e4;border-radius:12px;">`,
      `<p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#78716c;">Dear Cupid</p>`,
      `<h2 style="margin:0 0 12px;color:#1c1917;">Atur Ulang Password</h2>`,
      `<p style="margin:0 0 16px;color:#44403c;">Halo <strong>${safeName}</strong>, klik tombol di bawah ini untuk mengatur password baru akun <strong>Dear Cupid</strong> Anda:</p>`,
      `<p style="margin:0 0 18px;">`,
      `<a href="${safeResetUrl}" style="display:inline-block;background:#1A1816;color:#FAF7F2;text-decoration:none;padding:12px 20px;border-radius:9999px;font-size:13px;font-weight:600;letter-spacing:0.06em;">Atur Password Baru</a>`,
      `</p>`,
      `<p style="margin:0 0 12px;font-size:13px;color:#78716c;">Tautan ini berlaku selama ${expiresMinutes} menit dan hanya dapat digunakan satu kali.</p>`,
      `<p style="margin:0 0 16px;font-size:12px;color:#a8a29e;word-break:break-all;">Atau salin tautan berikut ke browser: ${safeResetUrl}</p>`,
      `<hr style="border:none;border-top:1px solid #e7e5e4;margin:16px 0;" />`,
      `<p style="margin:0;font-size:12px;color:#a8a29e;">Abaikan email ini jika Anda tidak meminta reset password. Email otomatis dari <a href="https://dearcupid.my.id" style="color:#57534e;text-decoration:none;font-weight:600;">Dear Cupid</a>.</p>`,
      `</div>`,
    ].join(""),
  };
}

export interface PaymentConfirmationEmailParams {
  to: string;
  customerName: string;
  orderCode: string;
  orderType: "activation" | "renewal";
  planName: string;
  amountIdr: number;
  paymentMethod: string;
  invitationSlug: string;
  expiresAtIso: string;
  appBaseUrl: string;
}

export function buildPaymentConfirmationEmail(
  params: PaymentConfirmationEmailParams,
): SendEmailInput {
  const safeName = escapeHtml(params.customerName);
  const safeOrderCode = escapeHtml(params.orderCode);
  const safePlanName = escapeHtml(params.planName);
  const safeMethod = escapeHtml(params.paymentMethod);
  const safeSlug = escapeHtml(params.invitationSlug);
  const baseUrl = params.appBaseUrl.replace(/\/+$/, "");
  const publicUrl = `${baseUrl}/u/${encodeURIComponent(params.invitationSlug)}`;
  const dashboardUrl = `${baseUrl}/dashboard`;
  const formattedAmount = `Rp ${params.amountIdr.toLocaleString("id-ID")}`;
  const formattedExpires = new Date(params.expiresAtIso).toLocaleDateString(
    "id-ID",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    },
  );
  const actionLabel =
    params.orderType === "renewal"
      ? "Perpanjangan Masa Aktif Berhasil — Dear Cupid"
      : "Undangan Dear Cupid Anda Sudah Aktif";

  return {
    to: params.to,
    subject: `${actionLabel} — /u/${params.invitationSlug}`,
    text: [
      `Dear Cupid — Konfirmasi Pembayaran`,
      "",
      `Halo ${params.customerName},`,
      "",
      `Pembayaran untuk pesanan ${params.orderCode} (${params.planName}, ${formattedAmount} via ${params.paymentMethod}) di Dear Cupid telah berhasil dikonfirmasi.`,
      `Undangan Anda (/u/${params.invitationSlug}) kini berstatus Aktif hingga ${formattedExpires}.`,
      "",
      `Lihat undangan publik: ${publicUrl}`,
      `Kelola di dashboard: ${dashboardUrl}`,
      "",
      `Terima kasih telah menggunakan Dear Cupid (https://dearcupid.my.id).`,
    ].join("\n"),
    html: [
      `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e7e5e4;border-radius:12px;">`,
      `<p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#78716c;">Dear Cupid</p>`,
      `<h2 style="margin:0 0 12px;color:#1c1917;">${escapeHtml(actionLabel)}</h2>`,
      `<p style="margin:0 0 16px;color:#44403c;">Halo <strong>${safeName}</strong>, pembayaran Anda telah kami terima dan undangan <strong>Dear Cupid</strong> Anda langsung aktif.</p>`,
      `<table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:14px;color:#292524;">`,
      `<tr><td style="padding:6px 0;color:#78716c;">Kode Order</td><td style="padding:6px 0;font-weight:600;">${safeOrderCode}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Paket</td><td style="padding:6px 0;font-weight:600;">${safePlanName}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Nominal</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(formattedAmount)}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Metode</td><td style="padding:6px 0;">${safeMethod}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Slug Undangan</td><td style="padding:6px 0;">/u/${safeSlug}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Aktif Hingga</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(formattedExpires)}</td></tr>`,
      `</table>`,
      `<p style="margin:0 0 16px;">`,
      `<a href="${escapeHtml(publicUrl)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600;">Buka Undangan Publik</a>`,
      `</p>`,
      `<p style="margin:0 0 16px;font-size:13px;color:#78716c;">Atau kelola daftar tamu &amp; RSVP melalui <a href="${escapeHtml(dashboardUrl)}" style="color:#1c1917;">Dashboard Dear Cupid</a>.</p>`,
      `<hr style="border:none;border-top:1px solid #e7e5e4;margin:16px 0;" />`,
      `<p style="margin:0;font-size:12px;color:#a8a29e;">Dikirim oleh <a href="https://dearcupid.my.id" style="color:#57534e;text-decoration:none;font-weight:600;">Dear Cupid</a> — Platform Undangan Pernikahan Digital.</p>`,
      `</div>`,
    ].join(""),
  };
}

export function buildCreditBundleConfirmationEmail(params: {
  to: string;
  customerName: string;
  orderCode: string;
  bundleName: string;
  creditsAmount: number;
  amountIdr: number;
  paymentMethod: string;
  newBalance: number;
  appBaseUrl: string;
}): SendEmailInput {
  const base = params.appBaseUrl.replace(/\/+$/, "");
  const dashboardUrl = `${base}/dashboard`;
  const safeName = escapeHtml(params.customerName);
  const safeOrderCode = escapeHtml(params.orderCode);
  const safeBundleName = escapeHtml(params.bundleName);
  const safeMethod = escapeHtml(params.paymentMethod);
  const formattedAmount = `Rp ${params.amountIdr.toLocaleString("id-ID")}`;

  return {
    to: params.to,
    subject: `Pembelian ${params.creditsAmount} Kredit Mitra Berhasil — Dear Cupid`,
    text: [
      `Dear Cupid — Konfirmasi Pembelian Kredit Mitra`,
      "",
      `Halo ${params.customerName},`,
      "",
      `Pembayaran untuk pesanan ${params.orderCode} (${params.bundleName} — +${params.creditsAmount} Kredit, ${formattedAmount} via ${params.paymentMethod}) telah berhasil dikonfirmasi.`,
      `Saldo kredit Anda saat ini: ${params.newBalance} Kredit.`,
      "",
      `Gunakan kredit langsung dari dashboard: ${dashboardUrl}`,
      "",
      `Terima kasih telah bermitra dengan Dear Cupid (https://dearcupid.my.id).`,
    ].join("\n"),
    html: [
      `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e7e5e4;border-radius:12px;">`,
      `<p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#78716c;">Dear Cupid</p>`,
      `<h2 style="margin:0 0 12px;color:#1c1917;">Kredit Mitra Berhasil Ditambahkan</h2>`,
      `<p style="margin:0 0 16px;color:#44403c;">Halo <strong>${safeName}</strong>, pembayaran bundling kredit Anda telah kami terima.</p>`,
      `<table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:14px;color:#292524;">`,
      `<tr><td style="padding:6px 0;color:#78716c;">Kode Order</td><td style="padding:6px 0;font-weight:600;">${safeOrderCode}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Paket Bundling</td><td style="padding:6px 0;font-weight:600;">${safeBundleName}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Kredit Ditambahkan</td><td style="padding:6px 0;font-weight:600;">+${params.creditsAmount} Kredit</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Total Saldo Kredit</td><td style="padding:6px 0;font-weight:600;">${params.newBalance} Kredit</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Nominal</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(formattedAmount)}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#78716c;">Metode</td><td style="padding:6px 0;">${safeMethod}</td></tr>`,
      `</table>`,
      `<p style="margin:0 0 16px;">`,
      `<a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600;">Buka Dashboard Mitra</a>`,
      `</p>`,
      `<hr style="border:none;border-top:1px solid #e7e5e4;margin:16px 0;" />`,
      `<p style="margin:0;font-size:12px;color:#a8a29e;">Dikirim oleh <a href="https://dearcupid.my.id" style="color:#57534e;text-decoration:none;font-weight:600;">Dear Cupid</a> — Platform Undangan Pernikahan Digital.</p>`,
      `</div>`,
    ].join(""),
  };
}

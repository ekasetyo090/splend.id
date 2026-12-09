import type { SendEmailInput } from "./types";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildOtpEmail(to: string, code: string): SendEmailInput {
  const safeCode = escapeHtml(code);
  return {
    to,
    subject: `Kode Login splend.id Anda: ${code}`,
    text: [
      `splend.id — Kode Verifikasi Login`,
      "",
      `Kode OTP login splend.id Anda adalah: ${code}.`,
      `Kode ini berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.`,
      "",
      `Dikirim otomatis oleh splend.id (https://splend.id)`,
    ].join("\n"),
    html: [
      `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e7e5e4;border-radius:12px;">`,
      `<p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#78716c;">splend.id</p>`,
      `<h2 style="margin:0 0 12px;color:#1c1917;">Kode Verifikasi Login splend.id</h2>`,
      `<p style="margin:0 0 16px;color:#44403c;">Gunakan kode 6 digit berikut untuk masuk ke dashboard <strong>splend.id</strong> Anda:</p>`,
      `<p style="margin:0 0 16px;font-size:28px;font-weight:700;letter-spacing:6px;color:#1c1917;">${safeCode}</p>`,
      `<p style="margin:0 0 16px;font-size:13px;color:#78716c;">Kode berlaku selama 10 menit. Abaikan email ini jika Anda tidak meminta login.</p>`,
      `<hr style="border:none;border-top:1px solid #e7e5e4;margin:16px 0;" />`,
      `<p style="margin:0;font-size:12px;color:#a8a29e;">Email otomatis dari <a href="https://splend.id" style="color:#57534e;text-decoration:none;font-weight:600;">splend.id</a>.</p>`,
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
      ? "Perpanjangan Masa Aktif Berhasil — splend.id"
      : "Undangan splend.id Anda Sudah Aktif";

  return {
    to: params.to,
    subject: `${actionLabel} — /u/${params.invitationSlug}`,
    text: [
      `splend.id — Konfirmasi Pembayaran`,
      "",
      `Halo ${params.customerName},`,
      "",
      `Pembayaran untuk pesanan ${params.orderCode} (${params.planName}, ${formattedAmount} via ${params.paymentMethod}) di splend.id telah berhasil dikonfirmasi.`,
      `Undangan Anda (/u/${params.invitationSlug}) kini berstatus Aktif hingga ${formattedExpires}.`,
      "",
      `Lihat undangan publik: ${publicUrl}`,
      `Kelola di dashboard: ${dashboardUrl}`,
      "",
      `Terima kasih telah menggunakan splend.id (https://splend.id).`,
    ].join("\n"),
    html: [
      `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e7e5e4;border-radius:12px;">`,
      `<p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#78716c;">splend.id</p>`,
      `<h2 style="margin:0 0 12px;color:#1c1917;">${escapeHtml(actionLabel)}</h2>`,
      `<p style="margin:0 0 16px;color:#44403c;">Halo <strong>${safeName}</strong>, pembayaran Anda telah kami terima dan undangan <strong>splend.id</strong> Anda langsung aktif.</p>`,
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
      `<p style="margin:0 0 16px;font-size:13px;color:#78716c;">Atau kelola daftar tamu &amp; RSVP melalui <a href="${escapeHtml(dashboardUrl)}" style="color:#1c1917;">Dashboard splend.id</a>.</p>`,
      `<hr style="border:none;border-top:1px solid #e7e5e4;margin:16px 0;" />`,
      `<p style="margin:0;font-size:12px;color:#a8a29e;">Dikirim oleh <a href="https://splend.id" style="color:#57534e;text-decoration:none;font-weight:600;">splend.id</a> — Platform Undangan Pernikahan Digital.</p>`,
      `</div>`,
    ].join(""),
  };
}

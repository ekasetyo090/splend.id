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
    subject: `Kode Login Anda: ${code}`,
    text: `Kode OTP login Anda adalah: ${code}. Kode ini berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.`,
    html: [
      `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e7e5e4;border-radius:12px;">`,
      `<h2 style="margin:0 0 12px;color:#1c1917;">Kode Verifikasi Login</h2>`,
      `<p style="margin:0 0 16px;color:#44403c;">Gunakan kode 6 digit berikut untuk masuk ke dashboard undangan digital Anda:</p>`,
      `<p style="margin:0 0 16px;font-size:28px;font-weight:700;letter-spacing:6px;color:#1c1917;">${safeCode}</p>`,
      `<p style="margin:0;font-size:13px;color:#78716c;">Kode berlaku selama 10 menit. Abaikan email ini jika Anda tidak meminta login.</p>`,
      `</div>`,
    ].join(""),
  };
}

import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { safeRedirectPath } from "@/core/security/redirect";

type AuthMode = "login" | "register" | "forgot" | "reset";

interface LoginFormProps {
  redirectTo: string;
  turnstileSiteKey: string;
  initialResetToken?: string;
  initialErrorCode?: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

const GOOGLE_OAUTH_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "Login dengan Google belum dikonfigurasi pada server ini. Silakan gunakan Email & Password.",
  google_access_denied: "Proses masuk dengan Google dibatalkan.",
  google_email_unverified:
    "Alamat email Google Anda belum terverifikasi oleh Google.",
  google_account_conflict:
    "Email ini sudah tertaut ke akun Google lain. Silakan hubungi dukungan atau login dengan Email & Password.",
  google_oauth_failed:
    "Gagal memverifikasi akun Google. Silakan coba lagi.",
};

export default function LoginForm({
  redirectTo,
  turnstileSiteKey,
  initialResetToken = "",
  initialErrorCode = "",
}: LoginFormProps) {
  const safeRedirect = safeRedirectPath(redirectTo, "/dashboard");
  const isMockTurnstile = !turnstileSiteKey || turnstileSiteKey === "mock";

  const [mode, setMode] = useState<AuthMode>(
    initialResetToken ? "reset" : "login",
  );
  const [registerStep, setRegisterStep] = useState<"form" | "verify">("form");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [turnstileToken, setTurnstileToken] = useState(
    isMockTurnstile ? "mock-turnstile-token" : "",
  );
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    if (!initialErrorCode) return null;
    return (
      GOOGLE_OAUTH_ERROR_MESSAGES[initialErrorCode] ??
      "Terjadi kendala saat autentikasi Google. Silakan coba lagi."
    );
  });
  const [info, setInfo] = useState<string | null>(null);

  const widgetRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (isMockTurnstile) {
      setTurnstileToken("mock-turnstile-token");
      return;
    }

    if (mode === "reset") {
      return;
    }

    widgetIdRef.current = undefined;
    setTurnstileToken("");

    const renderWidget = () => {
      if (!widgetRef.current || !window.turnstile) return;
      if (widgetIdRef.current) return;
      widgetIdRef.current = window.turnstile.render(widgetRef.current, {
        sitekey: turnstileSiteKey,
        callback: (token) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken(""),
      });
    };

    if (window.turnstile) {
      renderWidget();
      return () => {
        widgetIdRef.current = undefined;
      };
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]',
    );
    if (existingScript) {
      existingScript.addEventListener("load", renderWidget);
      return () => {
        existingScript.removeEventListener("load", renderWidget);
        widgetIdRef.current = undefined;
      };
    }

    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
    return () => {
      widgetIdRef.current = undefined;
    };
  }, [isMockTurnstile, turnstileSiteKey, mode, registerStep]);

  function resetTurnstileIfNeeded() {
    if (!isMockTurnstile && widgetIdRef.current) {
      setTurnstileToken("");
      window.turnstile?.reset(widgetIdRef.current);
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setRegisterStep("form");
    setOtpCode("");
    setError(null);
    setInfo(null);
    resetTurnstileIfNeeded();
  }

  async function handleLogin(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!turnstileToken) {
      setError("Selesaikan verifikasi keamanan Turnstile terlebih dahulu.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, turnstileToken }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(body.error?.message ?? "Email atau password salah.");
        resetTurnstileIfNeeded();
        return;
      }
      window.location.href = safeRedirect;
    } catch {
      setError("Terjadi gangguan jaringan saat mencoba masuk.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (password.length < 8) {
      setError("Password minimal 8 karakter.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Konfirmasi password tidak cocok.");
      return;
    }

    if (!turnstileToken) {
      setError("Selesaikan verifikasi keamanan Turnstile terlebih dahulu.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email,
          password,
          turnstileToken,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: {
          verificationRequired?: boolean;
          email?: string;
          expiresInSeconds?: number;
        };
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(body.error?.message ?? "Gagal mendaftar akun baru.");
        resetTurnstileIfNeeded();
        return;
      }

      const targetEmail = body.data?.email ?? email.trim().toLowerCase();
      setPendingEmail(targetEmail);
      setOtpCode("");
      setRegisterStep("verify");
      setInfo(
        `Kode verifikasi 6 digit telah dikirim ke ${targetEmail}. Berlaku selama 10 menit.`,
      );
      resetTurnstileIfNeeded();
    } catch {
      setError("Terjadi gangguan jaringan saat mendaftar.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const cleanCode = otpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError("Masukkan kode OTP 6 digit angka yang valid.");
      return;
    }

    const targetEmail = pendingEmail || email.trim().toLowerCase();
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: targetEmail,
          code: cleanCode,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(body.error?.message ?? "Kode OTP tidak valid atau kadaluarsa.");
        return;
      }
      window.location.href = safeRedirect;
    } catch {
      setError("Terjadi gangguan jaringan saat memverifikasi kode OTP.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    setError(null);
    setInfo(null);

    if (!turnstileToken) {
      setError(
        "Selesaikan verifikasi keamanan Turnstile terlebih dahulu sebelum mengirim ulang kode.",
      );
      return;
    }

    const targetEmail = pendingEmail || email.trim().toLowerCase();
    setResending(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: targetEmail,
          password,
          turnstileToken,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { email?: string };
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(body.error?.message ?? "Gagal mengirim ulang kode OTP.");
        resetTurnstileIfNeeded();
        return;
      }
      setOtpCode("");
      setInfo(
        `Kode verifikasi baru telah dikirim ke ${body.data?.email ?? targetEmail}.`,
      );
      resetTurnstileIfNeeded();
    } catch {
      setError("Terjadi gangguan jaringan saat mengirim ulang kode OTP.");
    } finally {
      setResending(false);
    }
  }

  async function handleForgotPassword(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!turnstileToken) {
      setError("Selesaikan verifikasi keamanan Turnstile terlebih dahulu.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, turnstileToken }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        data?: { message: string };
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(
          body.error?.message ?? "Gagal memproses permintaan reset password.",
        );
        resetTurnstileIfNeeded();
        return;
      }
      setInfo(
        body.data?.message ??
          "Jika email terdaftar, tautan untuk mengatur ulang password telah dikirim.",
      );
      resetTurnstileIfNeeded();
    } catch {
      setError("Terjadi gangguan jaringan saat meminta reset password.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (newPassword.length < 8) {
      setError("Password baru minimal 8 karakter.");
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setError("Konfirmasi password baru tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: resetToken,
          newPassword,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(
          body.error?.message ?? "Tautan reset password tidak valid atau kadaluarsa.",
        );
        return;
      }

      setResetToken("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPassword("");
      if (typeof window !== "undefined") {
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.delete("resetToken");
        window.history.replaceState({}, "", currentUrl.toString());
      }
      setMode("login");
      setInfo(
        "Password berhasil diperbarui. Silakan masuk menggunakan password baru Anda.",
      );
    } catch {
      setError("Terjadi gangguan jaringan saat menyimpan password baru.");
    } finally {
      setLoading(false);
    }
  }

  const googleLoginHref = `/api/auth/google?redirect=${encodeURIComponent(safeRedirect)}`;

  return (
    <div className="border border-[#E6DDD0] bg-white p-7 sm:p-8">
      {error && (
        <div
          role="alert"
          className="mb-5 border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}
      {info && (
        <div className="mb-5 border border-[#B5935B]/40 bg-[#FAF7F2] px-4 py-3 text-sm text-[#1A1816]">
          {info}
        </div>
      )}

      {(mode === "login" || mode === "register") && (
        <>
          <a
            href={googleLoginHref}
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-full border border-[#E6DDD0] bg-[#FAF7F2] px-5 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#1A1816] transition hover:border-[#B5935B] hover:bg-white"
          >
            <svg
              className="h-4 w-4 shrink-0"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Lanjutkan dengan Google</span>
          </a>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E6DDD0]" />
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#9B9185]">
              atau
            </span>
            <div className="h-px flex-1 bg-[#E6DDD0]" />
          </div>

          <div
            role="tablist"
            aria-label="Pilih metode autentikasi email"
            className="mb-6 grid grid-cols-2 border border-[#E6DDD0] bg-[#FAF7F2] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => switchMode("login")}
              className={`min-h-[40px] text-xs font-semibold uppercase tracking-[0.14em] transition ${
                mode === "login"
                  ? "bg-white text-[#1A1816] shadow-xs"
                  : "text-[#6B6257] hover:text-[#1A1816]"
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => switchMode("register")}
              className={`min-h-[40px] text-xs font-semibold uppercase tracking-[0.14em] transition ${
                mode === "register"
                  ? "bg-white text-[#1A1816] shadow-xs"
                  : "text-[#6B6257] hover:text-[#1A1816]"
              }`}
            >
              Daftar
            </button>
          </div>
        </>
      )}

      {mode === "login" && (
        <form
          onSubmit={handleLogin}
          data-hydrated={hydrated ? "true" : "false"}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="login-email"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Alamat Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
              >
                Password
              </label>
              <button
                type="button"
                onClick={() => switchMode("forgot")}
                className="text-xs font-medium text-[#9E7B42] transition hover:text-[#1A1816]"
              >
                Lupa Password?
              </button>
            </div>
            <input
              id="login-password"
              type="password"
              required
              maxLength={128}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password Anda"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          {!isMockTurnstile && <div ref={widgetRef} className="min-h-[65px]" />}

          <button
            type="submit"
            disabled={loading || !hydrated}
            className="min-h-[48px] w-full rounded-full bg-[#1A1816] px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF7F2] transition hover:bg-[#2E2A26] disabled:opacity-50"
          >
            {loading ? "Memproses..." : "Masuk ke Dashboard"}
          </button>
        </form>
      )}

      {mode === "register" && registerStep === "form" && (
        <form
          onSubmit={handleRegister}
          data-hydrated={hydrated ? "true" : "false"}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="register-name"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Nama Lengkap
            </label>
            <input
              id="register-name"
              type="text"
              required
              maxLength={100}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Andi & Siti"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Alamat Email
            </label>
            <input
              id="register-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Password (Min. 8 Karakter)
            </label>
            <input
              id="register-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="register-confirm-password"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Konfirmasi Password
            </label>
            <input
              id="register-confirm-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password Anda"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          {!isMockTurnstile && <div ref={widgetRef} className="min-h-[65px]" />}

          <button
            type="submit"
            disabled={loading || !hydrated}
            className="min-h-[48px] w-full rounded-full bg-[#1A1816] px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF7F2] transition hover:bg-[#2E2A26] disabled:opacity-50"
          >
            {loading ? "Mengirim Kode OTP..." : "Kirim Kode Verifikasi"}
          </button>
        </form>
      )}

      {mode === "register" && registerStep === "verify" && (
        <form
          onSubmit={handleVerifyOtp}
          data-hydrated={hydrated ? "true" : "false"}
          className="space-y-4"
        >
          <div className="border border-[#E6DDD0] bg-[#FAF7F2] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9E7B42]">
              Verifikasi Email
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#6B6257]">
              Masukkan kode OTP 6 digit yang telah kami kirim ke{" "}
              <strong className="break-all text-[#1A1816]">
                {pendingEmail || email}
              </strong>
              .
            </p>
          </div>

          <div>
            <label
              htmlFor="register-otp"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Kode OTP 6 Digit
            </label>
            <input
              id="register-otp"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              required
              maxLength={6}
              autoComplete="one-time-code"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="mt-2 min-h-[48px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-center font-mono text-xl font-semibold tracking-[0.35em] text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          {!isMockTurnstile && <div ref={widgetRef} className="min-h-[65px]" />}

          <button
            type="submit"
            disabled={loading || resending || !hydrated}
            className="min-h-[48px] w-full rounded-full bg-[#1A1816] px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF7F2] transition hover:bg-[#2E2A26] disabled:opacity-50"
          >
            {loading ? "Memverifikasi..." : "Verifikasi & Masuk ke Dashboard"}
          </button>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={loading || resending || !hydrated}
              onClick={handleResendOtp}
              className="min-h-[44px] w-full rounded-full border border-[#E6DDD0] bg-white px-4 py-2.5 text-xs font-medium text-[#1A1816] transition hover:border-[#B5935B] disabled:opacity-50"
            >
              {resending ? "Mengirim Ulang..." : "Kirim Ulang Kode"}
            </button>
            <button
              type="button"
              disabled={loading || resending}
              onClick={() => {
                setRegisterStep("form");
                setOtpCode("");
                setError(null);
                setInfo(null);
                resetTurnstileIfNeeded();
              }}
              className="min-h-[44px] w-full rounded-full border border-[#E6DDD0] bg-white px-4 py-2.5 text-xs font-medium text-[#6B6257] transition hover:border-[#B5935B] hover:text-[#1A1816] disabled:opacity-50"
            >
              Ubah Data Pendaftaran
            </button>
          </div>
        </form>
      )}

      {mode === "forgot" && (
        <form
          onSubmit={handleForgotPassword}
          data-hydrated={hydrated ? "true" : "false"}
          className="space-y-4"
        >
          <div className="mb-2">
            <h2 className="font-serif text-2xl font-normal text-[#1A1816]">
              Lupa Password
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6B6257]">
              Masukkan alamat email akun splend.id Anda. Kami akan mengirimkan
              tautan aman untuk mengatur password baru (berlaku 15 menit).
            </p>
          </div>

          <div>
            <label
              htmlFor="forgot-email"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Alamat Email
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          {!isMockTurnstile && <div ref={widgetRef} className="min-h-[65px]" />}

          <button
            type="submit"
            disabled={loading || !hydrated}
            className="min-h-[48px] w-full rounded-full bg-[#1A1816] px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF7F2] transition hover:bg-[#2E2A26] disabled:opacity-50"
          >
            {loading ? "Mengirim Tautan..." : "Kirim Tautan Reset Password"}
          </button>

          <button
            type="button"
            onClick={() => switchMode("login")}
            className="min-h-[44px] w-full rounded-full border border-[#E6DDD0] bg-white px-4 py-2.5 text-xs font-medium text-[#6B6257] transition hover:border-[#B5935B] hover:text-[#1A1816]"
          >
            &larr; Kembali ke Halaman Masuk
          </button>
        </form>
      )}

      {mode === "reset" && (
        <form
          onSubmit={handleResetPassword}
          data-hydrated={hydrated ? "true" : "false"}
          className="space-y-4"
        >
          <div className="mb-2">
            <h2 className="font-serif text-2xl font-normal text-[#1A1816]">
              Atur Password Baru
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6B6257]">
              Buat password baru minimal 8 karakter untuk mengamankan kembali
              akun splend.id Anda.
            </p>
          </div>

          <div>
            <label
              htmlFor="reset-password"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Password Baru (Min. 8 Karakter)
            </label>
            <input
              id="reset-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="reset-confirm-password"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Konfirmasi Password Baru
            </label>
            <input
              id="reset-confirm-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Ulangi password baru"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !hydrated}
            className="min-h-[48px] w-full rounded-full bg-[#1A1816] px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF7F2] transition hover:bg-[#2E2A26] disabled:opacity-50"
          >
            {loading ? "Menyimpan..." : "Simpan Password Baru"}
          </button>

          <button
            type="button"
            onClick={() => switchMode("login")}
            className="min-h-[44px] w-full rounded-full border border-[#E6DDD0] bg-white px-4 py-2.5 text-xs font-medium text-[#6B6257] transition hover:border-[#B5935B] hover:text-[#1A1816]"
          >
            &larr; Kembali ke Halaman Masuk
          </button>
        </form>
      )}
    </div>
  );
}

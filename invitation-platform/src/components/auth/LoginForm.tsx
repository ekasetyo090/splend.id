import { useEffect, useRef, useState, type SyntheticEvent } from "react";

interface LoginFormProps {
  redirectTo: string;
  turnstileSiteKey: string;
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

export default function LoginForm({
  redirectTo,
  turnstileSiteKey,
}: LoginFormProps) {
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [turnstileToken, setTurnstileToken] = useState(
    turnstileSiteKey === "mock" ? "mock-turnstile-token" : "",
  );
  const [loading, setLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const widgetRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (turnstileSiteKey === "mock" || !turnstileSiteKey) {
      setTurnstileToken("mock-turnstile-token");
      return;
    }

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
      return;
    }

    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
  }, [turnstileSiteKey]);

  async function handleRequestOtp(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!turnstileToken) {
      setError("Selesaikan verifikasi keamanan Turnstile terlebih dahulu.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, turnstileToken }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(body.error?.message ?? "Gagal mengirim OTP.");
        window.turnstile?.reset(widgetIdRef.current);
        return;
      }
      setStep("otp");
      setInfo(
        `Kode OTP 6 digit telah dikirim ke ${email}. Berlaku selama 10 menit.`,
      );
    } catch {
      setError("Terjadi gangguan jaringan saat meminta OTP.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          code: code.trim(),
          name: name.trim() || undefined,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };
      if (!res.ok || !body.ok) {
        setError(body.error?.message ?? "Kode OTP tidak valid.");
        return;
      }
      const safeRedirect = redirectTo.startsWith("/") ? redirectTo : "/dashboard";
      window.location.href = safeRedirect;
    } catch {
      setError("Terjadi gangguan jaringan saat verifikasi OTP.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="border border-[#E6DDD0] bg-white p-7 sm:p-8">
      {error && (
        <div className="mb-5 border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {info && (
        <div className="mb-5 border border-[#B5935B]/40 bg-[#FAF7F2] px-4 py-3 text-sm text-[#1A1816]">
          {info}
        </div>
      )}

      {step === "email" ? (
        <form
          onSubmit={handleRequestOtp}
          data-hydrated={hydrated ? "true" : "false"}
          className="space-y-5"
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
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="login-name"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Nama Lengkap{" "}
              <span className="font-normal normal-case tracking-normal text-[#9B9185]">
                (opsional untuk akun baru)
              </span>
            </label>
            <input
              id="login-name"
              type="text"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Andi & Siti"
              className="mt-2 min-h-[44px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          {turnstileSiteKey && turnstileSiteKey !== "mock" && (
            <div ref={widgetRef} className="min-h-[65px]" />
          )}

          <button
            type="submit"
            disabled={loading || !hydrated}
            className="min-h-[48px] w-full rounded-full bg-[#1A1816] px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF7F2] transition hover:bg-[#2E2A26] disabled:opacity-50"
          >
            {loading ? "Mengirim OTP..." : "Kirim Kode OTP"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-5">
          <div>
            <label
              htmlFor="login-otp"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6257]"
            >
              Kode OTP (6 Digit)
            </label>
            <input
              id="login-otp"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              className="mt-2 min-h-[52px] w-full border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-3 text-center font-serif text-2xl font-semibold tracking-[0.35em] text-[#1A1816] transition focus:border-[#1A1816] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || code.length !== 6}
            className="min-h-[48px] w-full rounded-full bg-[#1A1816] px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAF7F2] transition hover:bg-[#2E2A26] disabled:opacity-50"
          >
            {loading ? "Memverifikasi..." : "Masuk ke Dashboard"}
          </button>

          <button
            type="button"
            onClick={() => {
              setStep("email");
              setCode("");
              setError(null);
            }}
            className="min-h-[44px] w-full rounded-full border border-[#E6DDD0] bg-white px-4 py-2.5 text-xs font-medium text-[#6B6257] transition hover:border-[#B5935B] hover:text-[#1A1816]"
          >
            Ganti Email / Kirim Ulang OTP
          </button>
        </form>
      )}
    </div>
  );
}

import { useEffect, useRef } from "react";

export type StatusToastVariant = "error" | "success" | "info";

export interface StatusToastProps {
  variant: StatusToastVariant;
  message: string | null;
  onClose: () => void;
  autoDismissMs?: number;
}

const VARIANT_STYLES: Record<
  StatusToastVariant,
  {
    container: string;
    iconWrapper: string;
    closeBtn: string;
    title: string;
  }
> = {
  error: {
    container:
      "border border-rose-300 border-l-4 border-l-rose-600 bg-[#FFF5F5] text-rose-950 shadow-xl",
    iconWrapper: "bg-rose-100 text-rose-700",
    closeBtn:
      "text-rose-800 hover:bg-rose-100 focus-visible:outline-rose-700",
    title: "Perhatian",
  },
  success: {
    container:
      "border border-emerald-300 border-l-4 border-l-emerald-600 bg-[#F2FBF6] text-emerald-950 shadow-xl",
    iconWrapper: "bg-emerald-100 text-emerald-700",
    closeBtn:
      "text-emerald-800 hover:bg-emerald-100 focus-visible:outline-emerald-700",
    title: "Berhasil",
  },
  info: {
    container:
      "border border-[#E6DDD0] border-l-4 border-l-[#9E7B42] bg-[#FAF7F2] text-[#1A1816] shadow-xl",
    iconWrapper: "bg-[#F3EDE2] text-[#9E7B42]",
    closeBtn:
      "text-[#6B6257] hover:bg-[#EFE7DA] focus-visible:outline-[#1A1816]",
    title: "Informasi",
  },
};

function ToastIcon({ variant }: { variant: StatusToastVariant }) {
  if (variant === "error") {
    return (
      <svg
        className="h-4 w-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    );
  }

  if (variant === "success") {
    return (
      <svg
        className="h-4 w-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }

  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

export default function StatusToast({
  variant,
  message,
  onClose,
  autoDismissMs = 5000,
}: StatusToastProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!message || variant === "error") {
      return;
    }

    const timer = window.setTimeout(() => {
      onCloseRef.current();
    }, autoDismissMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [variant, message, autoDismissMs]);

  if (!message) {
    return null;
  }

  const style = VARIANT_STYLES[variant];
  const isError = variant === "error";

  return (
    <div
      data-testid="status-toast"
      data-variant={variant}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      className={`fixed bottom-5 inset-x-4 z-[120] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-full sm:max-w-md ${style.container}`}
    >
      <div className="flex items-start gap-3 px-4 py-3.5">
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${style.iconWrapper}`}
        >
          <ToastIcon variant={variant} />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-80">
            {style.title}
          </p>
          <p className="mt-0.5 text-sm font-medium leading-snug break-words">
            {message}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition focus-visible:outline-2 ${style.closeBtn}`}
        >
          ✕
        </button>
      </div>
    </div>
  );
}

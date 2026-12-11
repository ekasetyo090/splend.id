import type {
  PasswordStrengthResult,
  PasswordStrengthScore,
} from "@/core/security/password-policy";

interface PasswordStrengthIndicatorProps {
  password: string;
  strength: PasswordStrengthResult;
  idPrefix: string;
}

const SCORE_BAR_CLASS: Record<PasswordStrengthScore, string> = {
  0: "bg-[#E6DDD0]",
  1: "bg-rose-600",
  2: "bg-amber-500",
  3: "bg-[#B5935B]",
  4: "bg-emerald-700",
};

const SCORE_TEXT_CLASS: Record<PasswordStrengthScore, string> = {
  0: "text-rose-700",
  1: "text-rose-700",
  2: "text-amber-700",
  3: "text-[#9E7B42]",
  4: "text-emerald-800",
};

export default function PasswordStrengthIndicator({
  password,
  strength,
  idPrefix,
}: PasswordStrengthIndicatorProps) {
  const hasInput = password.length > 0;
  const activeBarClass = SCORE_BAR_CLASS[strength.score];
  const labelTextClass = hasInput
    ? SCORE_TEXT_CLASS[strength.score]
    : "text-[#6B6257]";

  const mandatoryItems = [
    {
      key: "minLength",
      label: "Minimal 8 karakter (maks. 128)",
      met: strength.checks.minLength,
    },
    {
      key: "hasLowercase",
      label: "Minimal 1 huruf kecil (a-z)",
      met: strength.checks.hasLowercase,
    },
    {
      key: "hasUppercase",
      label: "Minimal 1 huruf besar (A-Z)",
      met: strength.checks.hasUppercase,
    },
    {
      key: "hasNumber",
      label: "Minimal 1 angka (0-9)",
      met: strength.checks.hasNumber,
    },
  ];

  return (
    <div
      data-testid={`${idPrefix}-password-strength`}
      className="mt-2.5 border border-[#E6DDD0] bg-[#FAF7F2] p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6257]">
          Kekuatan Password
        </span>
        <span
          data-testid={`${idPrefix}-strength-label`}
          className={`text-xs font-semibold ${labelTextClass}`}
        >
          {hasInput ? strength.label : "Belum diisi"}
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Kekuatan password"
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={strength.score}
        className="mt-2 grid grid-cols-4 gap-1.5"
      >
        {[0, 1, 2, 3].map((segmentIndex) => {
          const isActive = hasInput && segmentIndex < strength.score;
          return (
            <span
              key={segmentIndex}
              className={`h-1.5 rounded-full transition-colors ${
                isActive ? activeBarClass : "bg-[#E6DDD0]"
              }`}
            />
          );
        })}
      </div>

      <ul className="mt-2.5 space-y-1 text-xs">
        {mandatoryItems.map((item) => (
          <li
            key={item.key}
            data-check={item.key}
            data-met={item.met ? "true" : "false"}
            className={`flex items-center gap-2 transition-colors ${
              item.met ? "text-[#1A1816]" : "text-[#6B6257]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                item.met
                  ? "border-[#B5935B] bg-[#B5935B]/15 text-[#9E7B42]"
                  : "border-[#E6DDD0] bg-white text-[#9B9185]"
              }`}
            >
              {item.met ? "✓" : ""}
            </span>
            <span>{item.label}</span>
          </li>
        ))}
        <li
          data-check="hasSymbol"
          data-met={strength.checks.hasSymbol ? "true" : "false"}
          className={`flex items-center gap-2 pt-0.5 text-[11px] transition-colors ${
            strength.checks.hasSymbol ? "text-emerald-800" : "text-[#6B6257]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
              strength.checks.hasSymbol
                ? "border-emerald-700 bg-emerald-700/10 text-emerald-800"
                : "border-[#E6DDD0] bg-white text-[#9B9185]"
            }`}
          >
            {strength.checks.hasSymbol ? "✓" : "+"}
          </span>
          <span>
            Opsional: tambah simbol (!@#$...) untuk status{" "}
            <strong className="font-semibold">Sangat Kuat</strong>
          </span>
        </li>
      </ul>
    </div>
  );
}

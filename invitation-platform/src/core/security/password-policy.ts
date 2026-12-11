import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const StrongPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password minimal ${PASSWORD_MIN_LENGTH} karakter.`)
  .max(PASSWORD_MAX_LENGTH, `Password maksimal ${PASSWORD_MAX_LENGTH} karakter.`)
  .regex(/[a-z]/, "Password wajib mengandung minimal 1 huruf kecil (a-z).")
  .regex(/[A-Z]/, "Password wajib mengandung minimal 1 huruf besar (A-Z).")
  .regex(/[0-9]/, "Password wajib mengandung minimal 1 angka (0-9).");

export interface PasswordStrengthChecks {
  minLength: boolean;
  hasLowercase: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
}

export type PasswordStrengthScore = 0 | 1 | 2 | 3 | 4;

export type PasswordStrengthLabel =
  | "Sangat Lemah"
  | "Lemah"
  | "Sedang"
  | "Kuat"
  | "Sangat Kuat";

export interface PasswordStrengthResult {
  checks: PasswordStrengthChecks;
  isAcceptable: boolean;
  score: PasswordStrengthScore;
  label: PasswordStrengthLabel;
}

const SCORE_LABELS: Record<PasswordStrengthScore, PasswordStrengthLabel> = {
  0: "Sangat Lemah",
  1: "Lemah",
  2: "Sedang",
  3: "Kuat",
  4: "Sangat Kuat",
};

/**
 * Evaluates password strength purely in-memory without I/O.
 * Acceptable passwords satisfy length >= 8, lowercase, uppercase, and number.
 * Adding a symbol elevates an acceptable password from "Kuat" (3) to "Sangat Kuat" (4).
 */
export function evaluatePasswordStrength(
  password: string,
): PasswordStrengthResult {
  const checks: PasswordStrengthChecks = {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    hasLowercase: /[a-z]/.test(password),
    hasUppercase: /[A-Z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  const isAcceptable =
    checks.minLength &&
    checks.hasLowercase &&
    checks.hasUppercase &&
    checks.hasNumber;

  let score: PasswordStrengthScore = 0;

  if (password.length === 0) {
    score = 0;
  } else if (!checks.minLength) {
    score = password.length >= 4 ? 1 : 0;
  } else if (isAcceptable) {
    score = checks.hasSymbol ? 4 : 3;
  } else {
    const classCount = [
      checks.hasLowercase,
      checks.hasUppercase,
      checks.hasNumber,
      checks.hasSymbol,
    ].filter(Boolean).length;
    score = classCount >= 2 ? 2 : 1;
  }

  return {
    checks,
    isAcceptable,
    score,
    label: SCORE_LABELS[score],
  };
}

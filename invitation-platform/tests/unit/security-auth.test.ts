import { describe, expect, it } from "vitest";
import {
  computeCodeChallengeS256,
  DEFAULT_PBKDF2_ITERATIONS,
  generateCodeVerifier,
  generateOtpCode,
  hashPassword,
  verifyPassword,
} from "@/core/security/crypto";
import { safeRedirectPath } from "@/core/security/redirect";

describe("PBKDF2 Password Hashing & Verification", () => {
  it("hashes passwords using pbkdf2_sha256 with >= 100,000 iterations and unique 16-byte salts", async () => {
    const hash1 = await hashPassword("RahasiaKuat123!");
    const hash2 = await hashPassword("RahasiaKuat123!");

    expect(hash1).toMatch(
      /^pbkdf2_sha256\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/,
    );
    expect(hash2).toMatch(
      /^pbkdf2_sha256\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/,
    );
    expect(hash1).not.toBe(hash2);
    expect(DEFAULT_PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(100_000);
  });

  it("verifies matching passwords and rejects wrong passwords or malformed hashes", async () => {
    const stored = await hashPassword("PasswordAman#2026");

    expect(await verifyPassword("PasswordAman#2026", stored)).toBe(true);
    expect(await verifyPassword("PasswordSalah#2026", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
    expect(await verifyPassword("PasswordAman#2026", "invalid-format")).toBe(
      false,
    );
    expect(
      await verifyPassword(
        "PasswordAman#2026",
        "pbkdf2_sha256$1000$00112233445566778899aabbccddeeff$0011",
      ),
    ).toBe(false);
  });

  it("rejects iteration counts lower than 100,000", async () => {
    await expect(hashPassword("secret123", 10_000)).rejects.toThrow();
  });
});

describe("OAuth 2.0 PKCE Helpers", () => {
  it("generates RFC 7636 compliant code_verifier and S256 code_challenge", async () => {
    const verifier = generateCodeVerifier();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
    expect(verifier).toMatch(/^[A-Za-z0-9\-_]+$/);

    const challenge = await computeCodeChallengeS256(verifier);
    expect(challenge).toMatch(/^[A-Za-z0-9\-_]+$/);
    expect(challenge.length).toBe(43); // 256-bit SHA-256 in unpadded base64url

    // Deterministic for the RFC 7636 Appendix B test vector
    const rfcVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const rfcChallenge = await computeCodeChallengeS256(rfcVerifier);
    expect(rfcChallenge).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("safeRedirectPath", () => {
  it("allows safe relative paths and preserves query strings", () => {
    expect(safeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(safeRedirectPath("/dashboard?template=the-wedding-times")).toBe(
      "/dashboard?template=the-wedding-times",
    );
    expect(safeRedirectPath("/admin#orders")).toBe("/admin#orders");
  });

  it("rejects protocol-relative URLs, external origins, backslashes, and control chars", () => {
    expect(safeRedirectPath("//evil.com")).toBe("/dashboard");
    expect(safeRedirectPath("///evil.com")).toBe("/dashboard");
    expect(safeRedirectPath("/\\evil.com")).toBe("/dashboard");
    expect(safeRedirectPath("https://evil.com/phish")).toBe("/dashboard");
    expect(safeRedirectPath("http://evil.com")).toBe("/dashboard");
    expect(safeRedirectPath("javascript:alert(1)")).toBe("/dashboard");
    expect(safeRedirectPath("/dashboard\r\nSet-Cookie: a=b")).toBe("/dashboard");
    expect(safeRedirectPath("")).toBe("/dashboard");
    expect(safeRedirectPath(null)).toBe("/dashboard");
    expect(safeRedirectPath(undefined)).toBe("/dashboard");
  });
});

describe("generateOtpCode", () => {
  it("generates zero-padded 6-digit numeric OTP codes", () => {
    const generated = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = generateOtpCode();
      expect(code).toMatch(/^\d{6}$/);
      generated.add(code);
    }
    expect(generated.size).toBeGreaterThan(1);
  });
});

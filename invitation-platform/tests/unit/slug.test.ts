import { describe, expect, it } from "vitest";
import { isValidSlug, validateSlug } from "@/core/security/slug";

describe("validateSlug", () => {
  it("accepts valid lowercase alphanumeric and hyphenated slugs", () => {
    expect(validateSlug("andi-siti-2026")).toEqual({
      valid: true,
      slug: "andi-siti-2026",
    });
    expect(isValidSlug("ab1")).toBe(true);
    expect(isValidSlug("a".repeat(60))).toBe(true);
  });

  it("rejects uppercase, spaces, special characters, and out-of-range lengths", () => {
    expect(isValidSlug("Andi-Siti")).toBe(false);
    expect(isValidSlug("andi siti")).toBe(false);
    expect(isValidSlug("andi_siti")).toBe(false);
    expect(isValidSlug("andi@siti")).toBe(false);
    expect(isValidSlug("ab")).toBe(false);
    expect(isValidSlug("a".repeat(61))).toBe(false);
    expect(isValidSlug("-andi-siti")).toBe(false);
    expect(isValidSlug("andi-siti-")).toBe(false);
    expect(isValidSlug("andi--siti")).toBe(false);
  });

  it("rejects reserved system slugs", () => {
    for (const reserved of ["admin", "api", "dashboard", "demo", "login"]) {
      const result = validateSlug(reserved);
      expect(result.valid).toBe(false);
    }
  });
});

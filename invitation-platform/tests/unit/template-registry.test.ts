import { describe, expect, it } from "vitest";
import { InvitationDataSchema } from "@/core/schemas/invitation";
import {
  getTemplateDefinition,
  isValidTemplateId,
  TEMPLATE_IDS,
  TEMPLATE_LIST,
  TEMPLATE_REGISTRY,
} from "@/templates/registry";

describe("Template Registry", () => {
  it("registers all 6 required templates with valid InvitationData", () => {
    expect(TEMPLATE_IDS).toEqual([
      "the-wedding-times",
      "airmail-to-forever",
      "boarding-pass",
      "full-foto",
      "instawedding",
      "scrapbook-v2",
    ]);
    expect(TEMPLATE_LIST).toHaveLength(6);

    for (const id of TEMPLATE_IDS) {
      const def = TEMPLATE_REGISTRY[id];
      expect(def).toBeDefined();
      expect(def.id).toBe(id);
      expect(def.thumbnailUrl).toBe(`/templates/${id}/thumbnail.png`);
      expect(InvitationDataSchema.safeParse(def.dummyData).success).toBe(true);
    }
  });

  it("validates template IDs and rejects unknown slugs", () => {
    expect(isValidTemplateId("scrapbook-v2")).toBe(true);
    expect(isValidTemplateId("scrapbook v2")).toBe(false);
    expect(getTemplateDefinition("the-wedding-times")?.name).toBe(
      "The Wedding Times",
    );
    expect(getTemplateDefinition("full-foto")?.name).toBe("The Lookbook");
    expect(getTemplateDefinition("full-foto")?.category).toBe("editorial");
    expect(getTemplateDefinition("unknown-template")).toBeNull();
  });
});

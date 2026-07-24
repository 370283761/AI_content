import { describe, expect, it } from "vitest";

import { confirmCoCreationSchema, updateCoCreationSourceSchema, updateStoryDecisionSchema } from "@/src/modules/co-creation/schemas";

describe("co-creation schemas", () => {
  it("accepts source certainty marks with valid ranges", () => {
    expect(updateCoCreationSourceSchema.parse({
      sourceContent: "女主必须在婚礼前找到证据",
      sourceMarks: [{ kind: "must_keep", start: 0, end: 2 }, { kind: "open", start: 10, end: 12 }],
    }).sourceMarks).toHaveLength(2);
    expect(updateCoCreationSourceSchema.safeParse({ sourceContent: "短文本", sourceMarks: [{ kind: "open", start: 0, end: 20 }] }).success).toBe(false);
  });

  it("keeps decision lifecycle separate from certainty status", () => {
    expect(updateStoryDecisionSchema.safeParse({ status: "answered", selectedOptionId: "evidence" }).success).toBe(true);
    expect(updateStoryDecisionSchema.safeParse({ status: "user_confirmed", selectedOptionId: "evidence" }).success).toBe(false);
  });

  it("requires explicit confirmation policy", () => {
    expect(confirmCoCreationSchema.safeParse({ allowAiAssumptions: true }).success).toBe(true);
    expect(confirmCoCreationSchema.safeParse({}).success).toBe(false);
  });
});

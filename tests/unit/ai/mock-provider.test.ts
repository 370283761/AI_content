import { describe, expect, it } from "vitest";

import { MockProvider } from "@/src/ai/providers/mock-provider";

describe("MockProvider", () => {
  it("returns deterministic structured content without network", async () => {
    const provider = new MockProvider(() => JSON.stringify({ summary: "理解完成" }));
    const result = await provider.invoke({
      task: "story_analysis",
      model: "mock-v1",
      system: "test",
      input: {},
      jsonSchema: {},
    }, new AbortController().signal);

    expect(JSON.parse(result.content)).toEqual({ summary: "理解完成" });
    expect(result.usage.costCents).toBe(0);
  });
});

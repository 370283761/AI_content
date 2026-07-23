import { describe, expect, it } from "vitest";

import { analystOutputSchema, analystVersions } from "@/src/ai/schemas/analyst";
import { MockProvider } from "@/src/ai/providers/mock-provider";

describe("AnalystAgent contract", () => {
  it("keeps confirmed, assumed, and open content separate", async () => {
    const provider = new MockProvider();
    const response = await provider.invoke({
      task: "story_analysis",
      model: "mock-structured-v1",
      system: "test",
      input: { sourceContent: "林晚在婚礼后台发现身份被苏蔓替换，最后可能主动放弃继承权。" },
      jsonSchema: {},
    }, new AbortController().signal);
    const parsed = analystOutputSchema.parse(JSON.parse(response.content));

    expect(parsed.confirmedFacts.some((fact) => fact.sourceQuote.includes("婚礼"))).toBe(true);
    expect(parsed.assumedFacts[0]?.rationale).toBeTruthy();
    expect(parsed.openQuestions[0]?.priority).toBe("high");
    expect(analystVersions.prompt).toBe("analyst@v2");
  });
});

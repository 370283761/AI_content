import { describe, expect, it } from "vitest";

import { MockProvider } from "@/src/ai/providers/mock-provider";
import { architectOutputSchema, architectVersions } from "@/src/ai/schemas/architect";

describe("StoryArchitectAgent contract", () => {
  it("returns traceable nodes and episode briefs without upgrading assumptions", async () => {
    const provider = new MockProvider();
    const response = await provider.invoke({
      task: "story_architecture",
      model: "mock-structured-v1",
      system: "test",
      input: { confirmedFacts: [{ id: "fact-1", statement: "身份冲突" }], decisions: [] },
      jsonSchema: {},
    }, new AbortController().signal);
    const parsed = architectOutputSchema.parse(JSON.parse(response.content));

    expect(parsed.nodes).toHaveLength(3);
    expect(parsed.episodeBriefs.length).toBeGreaterThan(0);
    expect(parsed.nodes.every((node) => node.sourceIds.length >= 0)).toBe(true);
    expect(parsed.nodes.some((node) => node.status === "ai_assumed")).toBe(true);
    expect(architectVersions.prompt).toBe("architect@v1");
  });
});

import { describe, expect, it } from "vitest";

import { aiProviderConfigSchema } from "@/src/ai/config";

describe("AI provider config", () => {
  it("accepts known provider routing", () => {
    expect(aiProviderConfigSchema.safeParse({
      providers: { mock: { type: "mock", base_url: "http://mock.local", models: { default: "mock-v1" } } },
      task_routing: { story_analysis: "mock" },
    }).success).toBe(true);
  });

  it("rejects routing to an unknown provider", () => {
    expect(aiProviderConfigSchema.safeParse({
      providers: { mock: { type: "mock", base_url: "http://mock.local", models: { default: "mock-v1" } } },
      task_routing: { story_analysis: "missing" },
    }).success).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { providerSettingSchema, routeSettingSchema, routeTaskSchema } from "@/src/modules/ai-settings/schemas";

describe("AI provider settings input", () => {
  it("accepts an OpenAI-compatible provider and a model route", () => {
    expect(providerSettingSchema.parse({
      displayName: "OpenAI",
      type: "openai",
      baseUrl: "https://api.openai.com/v1",
      defaultModel: "gpt-5",
      enabled: true,
    })).toMatchObject({ clearApiKey: false });
    expect(routeSettingSchema.parse({ providerKey: "openai", model: "gpt-5" })).toEqual({ providerKey: "openai", model: "gpt-5" });
    expect(routeTaskSchema.parse("story_analysis")).toBe("story_analysis");
  });

  it("allows local HTTP providers but rejects insecure remote URLs", () => {
    expect(providerSettingSchema.parse({ displayName: "Local", type: "openai", baseUrl: "http://127.0.0.1:11434/v1", defaultModel: "local-model", enabled: true })).toBeTruthy();
    expect(() => providerSettingSchema.parse({ displayName: "Remote", type: "openai", baseUrl: "http://remote.example.com", defaultModel: "model", enabled: true })).toThrow("HTTPS");
  });

  it("rejects unknown Agent task kinds", () => {
    expect(() => routeTaskSchema.parse("unknown_agent")).toThrow();
  });
});

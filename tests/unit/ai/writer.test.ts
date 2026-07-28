import { describe, expect, it } from "vitest";

import { MockProvider } from "@/src/ai/providers/mock-provider";
import { writerOutputSchema } from "@/src/ai/schemas/writer";

describe("WriterAgent", () => {
  it("returns a structured, duration-consistent episode script", async () => {
    const provider = new MockProvider();
    const response = await provider.invoke({
      task: "script_generation",
      model: "mock-structured-v1",
      system: "writer",
      input: {
        episodeSnapshot: {
          order: 1,
          title: "婚礼前夜",
          hook: "证据出现",
          goal: "找到证据",
          conflict: "苏蔓阻止林晚",
          mainPlot: "林晚追查身份",
          cliffhanger: "证据指向母亲",
        },
        seasonPlan: { arc: "追查被替换的人生" },
        relatedCharacters: [
          { name: "林晚", role: "protagonist" },
          { name: "苏蔓", role: "antagonist" },
        ],
        availableLocations: [{ name: "婚礼后台" }],
        styleProfile: { templateName: "二次元赛璐璐", aspectRatio: "9:16" },
        targetDurationSec: 60,
      },
      jsonSchema: {},
    }, new AbortController().signal);

    const output = writerOutputSchema.parse(JSON.parse(response.content));

    expect(output.scenes.length).toBeGreaterThanOrEqual(3);
    expect(output.scenes.map((scene) => scene.order)).toEqual(
      output.scenes.map((_scene, index) => index + 1),
    );
    expect(output.metrics.totalDurationSecEst).toBe(60);
    expect(output.scenes.flatMap((scene) => scene.characters)).toContain("林晚");
  });
});

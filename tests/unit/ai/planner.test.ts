import { describe, expect, it } from "vitest";

import { plannerOutputSchema } from "@/src/ai/schemas/planner";

describe("PlannerAgent schema", () => {
  it("accepts a season plan and consistency issues", () => {
    const result = plannerOutputSchema.safeParse({
      season: { arc: "身份真相逐步公开", characterGrowth: ["从怀疑到行动"], foreshadowings: ["出生证明缺口"] },
      episodes: [{
        order: 1,
        title: "婚礼前夜的证据",
        hook: "发现出生证明",
        goal: "找到证据",
        conflict: "对手阻止追查",
        mainPlot: "主角开始调查",
        cliffhanger: "证据指向亲近的人",
        durationSecEst: 60,
        shotCountEst: 12,
      }],
      consistencyIssues: [{ kind: "weak_conflict", episodeOrder: 1, message: "冲突需要更具体" }],
    });
    expect(result.success).toBe(true);
  });
});

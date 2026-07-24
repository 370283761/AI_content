import { SourceKind, StoryDecisionStatus } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { analyzeStory } from "@/src/modules/co-creation/analyst-service";
import { generateStoryDecisions } from "@/src/modules/co-creation/decision-service";
import { updateStoryDecision } from "@/src/modules/co-creation/service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

let projectId = "";

describe("DecisionAgent co-creation slice", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: `Decision slice ${Date.now()}`,
      sourceKind: SourceKind.idea,
      sourceContent: "林晚在婚礼后台发现身份被苏蔓替换，但关键证据和苏蔓的真实动机还没有想好。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
    await analyzeStory(projectId);
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("generates no more than three persisted high-impact decisions", async () => {
    const result = await generateStoryDecisions(projectId);
    expect(result.workspace.phase).toBe("decisions");
    expect(result.workspace.decisions.length).toBeGreaterThan(0);
    expect(result.workspace.decisions.length).toBeLessThanOrEqual(3);
    for (const decision of result.workspace.decisions) {
      const options = decision.options as Array<{ recommended?: boolean }>;
      expect(options.length).toBeGreaterThanOrEqual(2);
      expect(options.filter((option) => option.recommended).length).toBe(1);
    }
  });

  it("preserves answered decisions while replacing pending questions", async () => {
    const before = await prisma.storyWorkspace.findUniqueOrThrow({
      where: { projectId },
      include: { decisions: { orderBy: { order: "asc" } } },
    });
    const answered = before.decisions[0]!;
    const option = (answered.options as Array<{ id: string }>)[0]!;
    await updateStoryDecision(projectId, answered.id, {
      status: StoryDecisionStatus.answered,
      selectedOptionId: option.id,
    });

    const result = await generateStoryDecisions(projectId);
    expect(result.workspace.decisions.find((decision) => decision.id === answered.id)).toMatchObject({
      status: StoryDecisionStatus.answered,
      selectedOptionId: option.id,
    });
    const pending = result.workspace.decisions.filter((decision) => decision.status === StoryDecisionStatus.pending);
    expect(pending.length).toBeLessThanOrEqual(3);
    expect(pending.some((decision) => decision.question === answered.question)).toBe(false);
  });
});

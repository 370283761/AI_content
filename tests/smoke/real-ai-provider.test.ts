import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { analyzeStory } from "@/src/modules/co-creation/analyst-service";
import { setAIModelRoute } from "@/src/modules/ai-settings/service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

const run = process.env.RUN_REAL_AI_SMOKE === "1" ? describe : describe.skip;

run("real AI provider smoke", () => {
  let projectId = "";
  let workspaceId = "";
  let previousRoute: { providerKey: string; model: string } | null = null;

  beforeAll(async () => {
    const project = await createProject({
      name: `Real provider smoke ${Date.now()}`,
      sourceKind: "idea",
      sourceContent: "林晚在婚礼后台发现身份被替换，必须找到能被镜头表现的证据。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
    workspaceId = project.workspaceId;
    previousRoute = await prisma.aiModelRoute.findUnique({
      where: { workspaceId_taskKind: { workspaceId, taskKind: "story_analysis" } },
      select: { providerKey: true, model: true },
    });
    await setAIModelRoute("story_analysis", {
      providerKey: process.env.REAL_AI_PROVIDER ?? "claude",
      model: process.env.REAL_AI_MODEL ?? "claude-sonnet-4-5",
    });
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    if (workspaceId && previousRoute) {
      await prisma.aiModelRoute.upsert({
        where: { workspaceId_taskKind: { workspaceId, taskKind: "story_analysis" } },
        update: previousRoute,
        create: { workspaceId, taskKind: "story_analysis", ...previousRoute },
      });
    } else if (workspaceId) {
      await prisma.aiModelRoute.deleteMany({ where: { workspaceId, taskKind: "story_analysis" } });
    }
    await prisma.$disconnect();
  });

  it("returns a schema-valid understanding snapshot and records non-zero usage", async () => {
    const result = await analyzeStory(projectId);
    expect(result.workspace.analysisSnapshot).toBeTruthy();
    expect(result.task.provider).not.toBe("mock");
    expect(result.task.usage.outputTokens).toBeGreaterThan(0);
  });
});

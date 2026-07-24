import { SourceKind } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { analyzeStory } from "@/src/modules/co-creation/analyst-service";
import { generateStoryArchitecture } from "@/src/modules/co-creation/architect-service";
import { generateStoryDecisions } from "@/src/modules/co-creation/decision-service";
import { confirmCoCreation } from "@/src/modules/co-creation/confirmation-service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

let projectId = "";

describe("co-creation confirmation mapping", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: `Confirmation slice ${Date.now()}`,
      sourceKind: SourceKind.idea,
      sourceContent: "林晚在婚礼后台发现身份被苏蔓替换，但关键证据和苏蔓的真实动机还没有想好。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
    await analyzeStory(projectId);
    await generateStoryDecisions(projectId);
    await generateStoryArchitecture(projectId);
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("requires an explicit policy when decisions remain pending", async () => {
    await expect(confirmCoCreation(projectId, { allowAiAssumptions: false })).rejects.toMatchObject({ code: "PENDING_DECISIONS" });
    expect(await prisma.episode.count({ where: { season: { projectId } } })).toBe(0);
  });

  it("maps drafts transactionally and is idempotent", async () => {
    const result = await confirmCoCreation(projectId, { allowAiAssumptions: true });
    expect(result.phase).toBe("ready");
    expect(result.mapped.storyBible).toBe(1);
    expect(result.mapped.characters).toBeGreaterThan(0);
    expect(result.mapped.episodes).toBeGreaterThan(0);

    const again = await confirmCoCreation(projectId, { allowAiAssumptions: true });
    expect(again.ids.storyBibleId).toBe(result.ids.storyBibleId);
    expect(again.mapped.episodes).toBe(result.mapped.episodes);
    expect(await prisma.episode.count({ where: { season: { projectId } } })).toBe(result.mapped.episodes);
  });
});

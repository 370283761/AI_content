import { SourceKind } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { analyzeStory } from "@/src/modules/co-creation/analyst-service";
import { generateStoryArchitecture } from "@/src/modules/co-creation/architect-service";
import { generateStoryDecisions } from "@/src/modules/co-creation/decision-service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

let projectId = "";

describe("StoryArchitectAgent co-creation slice", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: `Architect slice ${Date.now()}`,
      sourceKind: SourceKind.idea,
      sourceContent: "林晚在婚礼后台发现身份被苏蔓替换，但关键证据和苏蔓的真实动机还没有想好。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
    await analyzeStory(projectId);
    await generateStoryDecisions(projectId);
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("persists traceable story and episode draft nodes without formal Episodes", async () => {
    const result = await generateStoryArchitecture(projectId);
    expect(result.workspace.phase).toBe("story_map");
    expect(result.workspace.nodes.filter((node) => node.kind === "story")).not.toHaveLength(0);
    expect(result.workspace.nodes.filter((node) => node.kind === "episode")).not.toHaveLength(0);
    expect(result.workspace.nodes.every((node) => Array.isArray(node.sourceRefs))).toBe(true);
    const episodeCount = await prisma.episode.count({ where: { season: { projectId } } });
    expect(episodeCount).toBe(0);
  });
});

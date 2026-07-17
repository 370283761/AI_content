import { SourceKind, StoryCertaintyStatus } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getCoCreationWorkspace, updateCoCreationSource, updateStoryFact } from "@/src/modules/co-creation/service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

let projectId = "";

describe("M2 co-creation workspace", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: `M2 canvas ${Date.now()}`,
      sourceKind: SourceKind.idea,
      sourceContent: "女主在婚礼前发现身份被替换，但还没想好关键证据。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("creates the workspace and persists source text with certainty marks", async () => {
    const initial = await getCoCreationWorkspace(projectId);
    expect(initial.workspace.phase).toBe("input");
    const sourceContent = "第一集必须从婚礼后台开始，证据暂时没想好。";
    const openStart = sourceContent.indexOf("证据");

    await updateCoCreationSource(projectId, {
      sourceContent,
      sourceMarks: [{ kind: "must_keep", start: 0, end: openStart }, { kind: "open", start: openStart, end: sourceContent.length }],
    });
    const refreshed = await getCoCreationWorkspace(projectId);
    expect(refreshed.source.content).toContain("婚礼后台");
    expect(refreshed.workspace.sourceMarks).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "must_keep" })]));
    expect((await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).lastStage).toBe("co_creation");
  });

  it("persists certainty independently and protects locked facts", async () => {
    const workspace = await prisma.storyWorkspace.findUniqueOrThrow({ where: { projectId } });
    const fact = await prisma.storyFact.create({
      data: { workspaceId: workspace.id, category: "opening", statement: "第一集从婚礼后台开始", status: StoryCertaintyStatus.user_confirmed, order: 1 },
    });
    const locked = await updateStoryFact(projectId, fact.id, { locked: true });
    expect(locked.status).toBe("user_confirmed");
    await expect(updateStoryFact(projectId, fact.id, { statement: "改成医院开场" })).rejects.toMatchObject({ code: "LOCKED_FIELDS" });
  });
});

import { ContentStatus, SourceKind } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { generatePlanning } from "@/src/modules/planning/service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

let projectId = "";

describe("PlannerAgent production planning slice", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: `Planner slice ${Date.now()}`,
      sourceKind: SourceKind.idea,
      sourceContent: "林晚在婚礼后台发现身份被苏蔓替换，必须找回证据。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("generates an idempotent season plan and preserves locked episodes", async () => {
    const first = await generatePlanning(projectId);
    expect(first.episodes).toHaveLength(6);
    expect(first.season.arc).toContain("身份");

    const second = await generatePlanning(projectId);
    expect(second.episodes).toHaveLength(6);
    expect(await prisma.episode.count({ where: { season: { projectId }, deletedAt: null } })).toBe(6);

    const locked = second.episodes.find((episode) => episode.order === 1);
    await prisma.episode.update({ where: { id: locked!.id }, data: { contentStatus: ContentStatus.locked, title: "用户锁定标题" } });
    const third = await generatePlanning(projectId);
    expect(third.skippedLockedEpisodeOrders).toContain(1);
    expect((await prisma.episode.findUniqueOrThrow({ where: { id: locked!.id } })).title).toBe("用户锁定标题");
  });
});

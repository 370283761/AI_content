import { SourceKind, StoryCertaintyStatus } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { analyzeStory } from "@/src/modules/co-creation/analyst-service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

let projectId = "";

describe("AnalystAgent co-creation slice", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: `Analyst slice ${Date.now()}`,
      sourceKind: SourceKind.idea,
      sourceContent: "林晚在婚礼后台发现身份被苏蔓替换，最后可能主动放弃继承权，但关键证据还没想好。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("persists separated facts and observable task attempts", async () => {
    const result = await analyzeStory(projectId);
    expect(result.workspace.phase).toBe("snapshot");
    expect(result.workspace.facts.some((fact) => fact.status === StoryCertaintyStatus.user_confirmed && fact.sourceQuote)).toBe(true);
    expect(result.workspace.facts.some((fact) => fact.status === StoryCertaintyStatus.ai_assumed && fact.rationale)).toBe(true);
    expect(result.workspace.facts.some((fact) => fact.status === StoryCertaintyStatus.open && fact.impact)).toBe(true);

    const task = await prisma.aITask.findUniqueOrThrow({ where: { id: result.task.id }, include: { attempts: true } });
    expect(task.promptVersion).toBe("analyst@v2");
    expect(task.schemaVersion).toBe("analyst-output@v2");
    expect(task.attempts).toHaveLength(1);
    expect(task.attempts[0]).toMatchObject({ attemptNo: 1, status: "success" });
  });

  it("preserves locked facts while replacing unlocked analysis output", async () => {
    const workspace = await prisma.storyWorkspace.findUniqueOrThrow({ where: { projectId }, include: { facts: { orderBy: { order: "asc" } } } });
    const locked = workspace.facts[0]!;
    await prisma.storyFact.update({ where: { id: locked.id }, data: { locked: true, statement: "用户手动校正并锁定的事实" } });
    const beforeCount = workspace.facts.length;

    const result = await analyzeStory(projectId);
    expect(result.workspace.facts.find((fact) => fact.id === locked.id)).toMatchObject({ statement: "用户手动校正并锁定的事实", locked: true });
    expect(result.workspace.facts.length).toBeGreaterThanOrEqual(beforeCount);
  });
});

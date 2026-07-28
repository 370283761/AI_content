import { SourceKind } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { AIGatewayError, invokeAI } from "@/src/ai/gateway";
import { clearAIProviderOverrides, registerAIProvider } from "@/src/ai/provider-registry";
import { MockProvider } from "@/src/ai/providers/mock-provider";
import { setAIModelRoute, upsertAIProviderSetting } from "@/src/modules/ai-settings/service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";
import { GET as getTaskRoute } from "@/app/api/tasks/[id]/route";

const outputSchema = z.object({ summary: z.string().min(1), score: z.number().int().min(1) });
let projectId = "";
let workspaceId = "";

describe("AI gateway", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: `M2 gateway ${Date.now()}`,
      sourceKind: SourceKind.idea,
      sourceContent: "测试故事",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
    workspaceId = project.workspaceId;
  });

  beforeEach(async () => {
    clearAIProviderOverrides();
    await prisma.aiModelRoute.deleteMany({ where: { workspaceId } });
    await prisma.aiProviderSetting.deleteMany({ where: { workspaceId } });
  });

  afterAll(async () => {
    clearAIProviderOverrides();
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("persists a successful structured task", async () => {
    registerAIProvider(new MockProvider(() => JSON.stringify({ summary: "理解完成", score: 1 })));
    const result = await invokeAI({ projectId, task: "story_analysis", schema: outputSchema, system: "test", input: { story: "内容" } });
    const task = await prisma.aITask.findUniqueOrThrow({ where: { id: result.taskId }, include: { attempts: true } });

    expect(result.data).toEqual({ summary: "理解完成", score: 1 });
    expect(task.status).toBe("success");
    expect(task.retryCount).toBe(0);
    expect(task.traceId).toBe(result.traceId);
    expect(task.attempts).toHaveLength(1);
    expect(task.attempts[0]).toMatchObject({ attemptNo: 1, kind: "initial", status: "success" });
  });

  it("uses the workspace provider and model route and records the actual selection", async () => {
    await upsertAIProviderSetting("workspace-mock", {
      displayName: "Workspace Mock",
      type: "mock",
      baseUrl: "http://mock.local",
      defaultModel: "workspace-structured-v2",
      enabled: true,
    });
    await setAIModelRoute("story_analysis", { providerKey: "workspace-mock", model: "workspace-analysis-v3" });
    const workspaceProvider = new MockProvider(() => JSON.stringify({ summary: "工作空间路由生效", score: 3 }));
    registerAIProvider({ name: "workspace-mock", invoke: workspaceProvider.invoke.bind(workspaceProvider) });

    const result = await invokeAI({ projectId, task: "story_analysis", schema: outputSchema, system: "test", input: { sourceContent: "测试故事" } });
    const task = await prisma.aITask.findUniqueOrThrow({ where: { id: result.taskId } });

    expect(result).toMatchObject({ provider: "workspace-mock", model: "workspace-analysis-v3" });
    expect(task).toMatchObject({ provider: "workspace-mock", model: "workspace-analysis-v3", status: "success" });
  });

  it("lets an internal request override the workspace provider and model without changing the saved route", async () => {
    await upsertAIProviderSetting("workspace-mock", {
      displayName: "Workspace Mock",
      type: "mock",
      baseUrl: "http://mock.local",
      defaultModel: "workspace-structured-v2",
      enabled: true,
    });
    await setAIModelRoute("story_analysis", { providerKey: "workspace-mock", model: "workspace-analysis-v3" });
    registerAIProvider(new MockProvider(() => JSON.stringify({ summary: "单次覆盖生效", score: 4 })));

    const result = await invokeAI({
      projectId,
      task: "story_analysis",
      schema: outputSchema,
      system: "test",
      input: {},
      provider: "mock",
      model: "request-only-model",
    });

    expect(result).toMatchObject({ provider: "mock", model: "request-only-model" });
    expect((await prisma.aiModelRoute.findFirstOrThrow({ where: { workspaceId, taskKind: "story_analysis" } }))).toMatchObject({
      providerKey: "workspace-mock",
      model: "workspace-analysis-v3",
    });
  });

  it("returns task status from the polling API", async () => {
    registerAIProvider(new MockProvider(() => JSON.stringify({ summary: "可查询", score: 1 })));
    const result = await invokeAI({ projectId, task: "story_analysis", schema: outputSchema, system: "test", input: {} });
    const response = await getTaskRoute(new Request(`http://localhost/api/tasks/${result.taskId}`), {
      params: Promise.resolve({ id: result.taskId }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.id).toBe(result.taskId);
    expect(body.status).toBe("success");
    expect(body.traceId).toBe(result.traceId);
  });

  it("repairs invalid JSON and records retry count", async () => {
    let calls = 0;
    registerAIProvider(new MockProvider((request) => {
      calls += 1;
      expect(request.repair?.attempt).toBe(calls === 1 ? undefined : calls - 1);
      return calls < 3 ? "not-json" : JSON.stringify({ summary: "已修复", score: 2 });
    }));

    const result = await invokeAI({ projectId, task: "story_analysis", schema: outputSchema, system: "test", input: {} });
    const task = await prisma.aITask.findUniqueOrThrow({ where: { id: result.taskId }, include: { attempts: { orderBy: { attemptNo: "asc" } } } });
    expect(result.data.summary).toBe("已修复");
    expect(task.retryCount).toBe(2);
    expect(calls).toBe(3);
    expect(task.attempts.map((attempt) => [attempt.kind, attempt.status])).toEqual([
      ["initial", "invalid"],
      ["repair", "invalid"],
      ["repair", "success"],
    ]);
  });

  it("persists failures after two repair attempts", async () => {
    registerAIProvider(new MockProvider(() => JSON.stringify({ summary: "缺少 score" })));
    let failure: AIGatewayError | undefined;
    try {
      await invokeAI({ projectId, task: "story_analysis", schema: outputSchema, system: "test", input: {} });
    } catch (error) {
      failure = error as AIGatewayError;
    }
    expect(failure).toBeInstanceOf(AIGatewayError);
    const task = await prisma.aITask.findUniqueOrThrow({ where: { id: failure!.taskId }, include: { attempts: { orderBy: { attemptNo: "asc" } } } });
    expect(task.status).toBe("failed");
    expect(task.retryCount).toBe(2);
    expect(task.error).toContain("validation failed");
    expect(task.attempts).toHaveLength(3);
    expect(task.attempts.every((attempt) => attempt.status === "invalid")).toBe(true);
  });

  it("keeps provider failures separate from a previous invalid output", async () => {
    let calls = 0;
    registerAIProvider(new MockProvider(() => {
      calls += 1;
      if (calls === 1) return JSON.stringify({ summary: "缺少 score" });
      if (calls === 2) throw new Error("temporary provider failure");
      return JSON.stringify({ summary: "恢复成功", score: 1 });
    }));

    const result = await invokeAI({ projectId, task: "story_analysis", schema: outputSchema, system: "test", input: {} });
    const task = await prisma.aITask.findUniqueOrThrow({ where: { id: result.taskId }, include: { attempts: { orderBy: { attemptNo: "asc" } } } });
    expect(task.attempts.map((attempt) => attempt.status)).toEqual(["invalid", "failed", "success"]);
    expect(task.attempts[1].rawOutput).toBeNull();
    expect(task.attempts[1].error).toContain("temporary provider failure");
  });

  it("times out, retries, and records a failed task", async () => {
    registerAIProvider(new MockProvider(() => new Promise<string>(() => undefined)));
    let failure: AIGatewayError | undefined;
    try {
      await invokeAI({ projectId, task: "story_analysis", schema: outputSchema, system: "test", input: {}, hints: { timeoutMs: 5 } });
    } catch (error) {
      failure = error as AIGatewayError;
    }
    const task = await prisma.aITask.findUniqueOrThrow({ where: { id: failure!.taskId }, include: { attempts: true } });
    expect(task.status).toBe("failed");
    expect(task.retryCount).toBe(2);
    expect(task.error).toContain("timeout");
    expect(task.attempts).toHaveLength(3);
    expect(task.attempts.every((attempt) => attempt.status === "failed")).toBe(true);
  });
});

import { SourceKind } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { confirmEpisodeScript, generateEpisodeScript, setSceneLock } from "@/src/modules/script/service";
import { AIGatewayError } from "@/src/ai/gateway";
import { clearAIProviderOverrides, registerAIProvider } from "@/src/ai/provider-registry";
import { MockProvider } from "@/src/ai/providers/mock-provider";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";
import { ApiError } from "@/src/shared/http/api-error";
import { POST as generateScriptRoute } from "@/app/api/episodes/[id]/script/generate/route";
import { POST as confirmScriptRoute } from "@/app/api/episodes/[id]/script/confirm/route";
import { PATCH as lockSceneRoute } from "@/app/api/scenes/[id]/lock/route";

let projectId = "";
let episodeId = "";
let protagonistId = "";
let locationId = "";

describe("WriterAgent script generation", () => {
  beforeAll(async () => {
    const project = await createProject({
      name: `Writer slice ${Date.now()}`,
      sourceKind: SourceKind.idea,
      sourceContent: "林晚在婚礼后台发现身份被苏蔓替换，必须找回证据。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
    const season = await prisma.season.findFirstOrThrow({ where: { projectId } });
    const episode = await prisma.episode.create({
      data: {
        seasonId: season.id,
        order: 1,
        title: "婚礼前夜",
        hook: "证据出现",
        goal: "找到证据",
        conflict: "苏蔓阻止林晚",
        mainPlot: "林晚追查身份",
        cliffhanger: "证据指向母亲",
        targetDuration: 60,
      },
    });
    episodeId = episode.id;
    const character = await prisma.character.create({
      data: { projectId, name: "林晚", role: "protagonist", identity: "身份被替换的女主角" },
    });
    await prisma.character.create({
      data: { projectId, name: "苏蔓", role: "antagonist", identity: "阻止女主追查真相的堂姐" },
    });
    protagonistId = character.id;
    const location = await prisma.location.create({ data: { projectId, name: "婚礼后台" } });
    locationId = location.id;
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("generates and persists an atomic structured script with asset references", async () => {
    const generated = await generateEpisodeScript(episodeId, {});
    expect(generated.scenes).toHaveLength(3);
    expect(generated.metrics.totalDurationSecEst).toBe(60);
    expect(generated.scenes[0]).toMatchObject({ order: 1, durationEst: 15 });
    expect(generated.scenes[0].characterIds).toEqual(expect.arrayContaining([protagonistId]));
    expect(generated.scenes[0].locationId).toBe(locationId);
    expect(generated.task).toMatchObject({ provider: "mock", model: "mock-structured-v1" });
  });

  it("preserves a locked scene during regeneration", async () => {
    const firstScene = await prisma.scene.findFirstOrThrow({ where: { episodeId, order: 1, deletedAt: null } });
    await prisma.scene.update({ where: { id: firstScene.id }, data: { title: "用户锁定开场" } });
    await setSceneLock(firstScene.id, { locked: true });

    const regenerated = await generateEpisodeScript(episodeId, {});
    const locked = regenerated.scenes.find((scene) => scene.order === 1);

    expect(locked).toMatchObject({ title: "用户锁定开场", contentStatus: "locked" });
    expect(regenerated.warnings.some((warning) => warning.includes("锁定字段"))).toBe(true);
  });

  it("warns on unknown references without creating assets", async () => {
    const beforeCharacters = await prisma.character.count({ where: { projectId, deletedAt: null } });
    const beforeLocations = await prisma.location.count({ where: { projectId, deletedAt: null } });
    registerAIProvider(new MockProvider(() => JSON.stringify({
      scenes: [{
        order: 1,
        title: "未知引用测试",
        location: "不存在的地点",
        time: "夜",
        durationSecEst: 60,
        characters: ["不存在的角色"],
        visualDescription: "测试未知引用不会创建资产。",
        actions: ["主角观察现场"],
        dialogues: [{ speaker: "不存在的角色", line: "你是谁？" }],
        narration: "",
        emotionalGoal: "悬疑",
      }],
      metrics: { totalDurationSecEst: 60, dialogueDurationSecEst: 3, suggestedShotCount: 12 },
      warnings: [],
    })));

    const regenerated = await generateEpisodeScript(episodeId, {});

    expect(regenerated.warnings).toEqual(expect.arrayContaining([
      "未知角色“不存在的角色”未写入场景引用",
      "未知地点“不存在的地点”未写入场景引用",
    ]));
    expect(await prisma.character.count({ where: { projectId, deletedAt: null } })).toBe(beforeCharacters);
    expect(await prisma.location.count({ where: { projectId, deletedAt: null } })).toBe(beforeLocations);
    clearAIProviderOverrides();
  });

  it("rejects regeneration after a shot exists", async () => {
    const scene = await prisma.scene.findFirstOrThrow({ where: { episodeId, deletedAt: null }, orderBy: { order: "asc" } });
    await prisma.shot.create({
      data: {
        sceneId: scene.id,
        order: 1,
        durationEst: 4,
        fields: { action: "保留已有镜头" },
      },
    });
    const beforeScenes = await prisma.scene.findMany({ where: { episodeId, deletedAt: null }, orderBy: { order: "asc" } });
    let failure: unknown;
    try {
      await generateEpisodeScript(episodeId, {});
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ code: "SCRIPT_HAS_SHOTS", status: 409 });
    expect(await prisma.scene.findMany({ where: { episodeId, deletedAt: null }, orderBy: { order: "asc" } })).toEqual(beforeScenes);
  });

  it("keeps existing scenes unchanged when Writer output cannot pass Schema validation", async () => {
    const season = await prisma.season.findFirstOrThrow({ where: { projectId } });
    const failedEpisode = await prisma.episode.create({
      data: { seasonId: season.id, order: 2, title: "校验失败集", targetDuration: 60 },
    });
    await prisma.scene.create({
      data: { episodeId: failedEpisode.id, order: 1, title: "原始场景", durationEst: 60 },
    });
    const beforeScenes = await prisma.scene.findMany({ where: { episodeId: failedEpisode.id, deletedAt: null }, orderBy: { order: "asc" } });
    registerAIProvider(new MockProvider(() => JSON.stringify({ invalid: true })));

    let failure: unknown;
    try {
      await generateEpisodeScript(failedEpisode.id, {});
    } catch (error) {
      failure = error;
    }

    expect(failure).toBeInstanceOf(AIGatewayError);
    expect(await prisma.scene.findMany({ where: { episodeId: failedEpisode.id, deletedAt: null }, orderBy: { order: "asc" } })).toEqual(beforeScenes);
    clearAIProviderOverrides();
  });

  it("confirms the script without creating shots", async () => {
    const confirmed = await confirmEpisodeScript(episodeId, { confirmed: true });
    expect(confirmed).toMatchObject({ episodeId, contentStatus: "confirmed", sceneCount: 1, totalDurationSecEst: 15 });
    expect(await prisma.shot.count({ where: { scene: { episodeId }, deletedAt: null } })).toBe(1);
  });

  it("exposes generation, scene locking and confirmation through public route DTOs", async () => {
    const season = await prisma.season.findFirstOrThrow({ where: { projectId } });
    const routeEpisode = await prisma.episode.create({ data: { seasonId: season.id, order: 3, title: "API 路由集", targetDuration: 60 } });
    const generatedResponse = await generateScriptRoute(
      new Request(`http://localhost/api/episodes/${routeEpisode.id}/script/generate`, { method: "POST", body: "{}" }),
      { params: Promise.resolve({ id: routeEpisode.id }) },
    );
    expect(generatedResponse.status).toBe(200);
    const generatedBody = await generatedResponse.json();
    expect(generatedBody.scenes).toHaveLength(3);
    expect(generatedBody.task).not.toHaveProperty("rawOutput");

    const sceneId = generatedBody.scenes[0].id as string;
    const lockResponse = await lockSceneRoute(
      new Request(`http://localhost/api/scenes/${sceneId}/lock`, { method: "PATCH", body: JSON.stringify({ locked: true }) }),
      { params: Promise.resolve({ id: sceneId }) },
    );
    expect(lockResponse.status).toBe(200);
    expect(await lockResponse.json()).toMatchObject({ id: sceneId, contentStatus: "locked" });

    const unlockResponse = await lockSceneRoute(
      new Request(`http://localhost/api/scenes/${sceneId}/lock`, { method: "PATCH", body: JSON.stringify({ locked: false }) }),
      { params: Promise.resolve({ id: sceneId }) },
    );
    expect(unlockResponse.status).toBe(200);
    expect(await unlockResponse.json()).toMatchObject({ id: sceneId, contentStatus: "confirmed" });

    const confirmResponse = await confirmScriptRoute(
      new Request(`http://localhost/api/episodes/${routeEpisode.id}/script/confirm`, { method: "POST", body: JSON.stringify({ confirmed: true }) }),
      { params: Promise.resolve({ id: routeEpisode.id }) },
    );
    expect(confirmResponse.status).toBe(200);
    expect(await confirmResponse.json()).toMatchObject({ episodeId: routeEpisode.id, contentStatus: "confirmed", sceneCount: 3 });
  });

  it("maps invalid and protected API requests to stable error codes", async () => {
    const invalidJson = await generateScriptRoute(
      new Request(`http://localhost/api/episodes/${episodeId}/script/generate`, { method: "POST", body: "{" }),
      { params: Promise.resolve({ id: episodeId }) },
    );
    expect(invalidJson.status).toBe(400);
    expect((await invalidJson.json()).error.code).toBe("INVALID_JSON");

    const invalidConfirmation = await confirmScriptRoute(
      new Request(`http://localhost/api/episodes/${episodeId}/script/confirm`, { method: "POST", body: JSON.stringify({ confirmed: false }) }),
      { params: Promise.resolve({ id: episodeId }) },
    );
    expect(invalidConfirmation.status).toBe(400);
    expect((await invalidConfirmation.json()).error.code).toBe("INVALID_REQUEST");

    const missingScene = await lockSceneRoute(
      new Request("http://localhost/api/scenes/missing/lock", { method: "PATCH", body: JSON.stringify({ locked: true }) }),
      { params: Promise.resolve({ id: randomUUID() }) },
    );
    expect(missingScene.status).toBe(404);
    expect((await missingScene.json()).error.code).toBe("SCENE_NOT_FOUND");

    const protectedGeneration = await generateScriptRoute(
      new Request(`http://localhost/api/episodes/${episodeId}/script/generate`, { method: "POST", body: "{}" }),
      { params: Promise.resolve({ id: episodeId }) },
    );
    expect(protectedGeneration.status).toBe(409);
    expect((await protectedGeneration.json()).error.code).toBe("SCRIPT_HAS_SHOTS");
  });
});

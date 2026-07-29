import { Prisma } from "@prisma/client";

import { invokeAI } from "@/src/ai/gateway";
import { renderPrompt } from "@/src/ai/prompts/registry";
import { writerOutputSchema, writerVersions, type WriterOutput } from "@/src/ai/schemas/writer";
import { getProject } from "@/src/modules/projects/service";
import { scriptConfirmSchema, sceneLockSchema, scriptGenerateRequestSchema } from "@/src/modules/script/schemas";
import { lockGuard } from "@/src/modules/versioning/lock-guard";
import { prisma } from "@/src/shared/db/prisma";
import { ApiError } from "@/src/shared/http/api-error";

type SceneRecord = {
  id: string;
  episodeId: string;
  order: number;
  title: string;
  locationId: string | null;
  timeOfDay: string;
  durationEst: number;
  characterIds: Prisma.JsonValue;
  visualDescription: string;
  actions: Prisma.JsonValue;
  dialogues: Prisma.JsonValue;
  narration: string;
  emotionalGoal: string;
  contentStatus: "draft" | "pending" | "confirmed" | "locked";
  lockedFields: Prisma.JsonValue;
  deletedAt: Date | null;
};

function unknownReferenceWarning(kind: "角色" | "地点", name: string) {
  return `未知${kind}“${name}”未写入场景引用`;
}

function episodeWithProject(episodeId: string) {
  return prisma.episode.findFirst({
    where: { id: episodeId, deletedAt: null },
    include: { season: true },
  });
}

function scenePatch(
  generated: WriterOutput["scenes"][number],
  characterIds: string[],
  locationId: string | null,
) {
  return {
    title: generated.title,
    locationId,
    timeOfDay: generated.time,
    durationEst: generated.durationSecEst,
    characterIds: characterIds as Prisma.InputJsonValue,
    visualDescription: generated.visualDescription,
    actions: generated.actions as Prisma.InputJsonValue,
    dialogues: generated.dialogues as Prisma.InputJsonValue,
    narration: generated.narration ?? "",
    emotionalGoal: generated.emotionalGoal,
    contentStatus: "draft" as const,
  };
}

function sceneMetrics(scenes: Array<{ durationEst: number; dialogues: Prisma.JsonValue }>) {
  const totalDurationSecEst = scenes.reduce((sum, scene) => sum + scene.durationEst, 0);
  const dialogueCharacters = scenes.flatMap((scene) => {
    if (!Array.isArray(scene.dialogues)) return [];
    return scene.dialogues.flatMap((dialogue) => {
      if (!dialogue || typeof dialogue !== "object" || Array.isArray(dialogue)) return [];
      return typeof (dialogue as { line?: unknown }).line === "string" ? [(dialogue as { line: string }).line] : [];
    });
  }).join("").length;
  return {
    totalDurationSecEst,
    dialogueDurationSecEst: Math.round(dialogueCharacters / 4),
    suggestedShotCount: Math.max(8, Math.min(15, Math.ceil(totalDurationSecEst / 5))),
  };
}

export async function generateEpisodeScript(episodeId: string, input: unknown = {}) {
  scriptGenerateRequestSchema.parse(input);
  const episode = await episodeWithProject(episodeId);
  if (!episode) throw new ApiError(404, "EPISODE_NOT_FOUND", "分集不存在");
  if (episode.contentStatus === "locked") throw new ApiError(409, "EPISODE_LOCKED", "分集已锁定，无法生成剧本");
  const activeShotCount = await prisma.shot.count({ where: { scene: { episodeId }, deletedAt: null } });
  if (activeShotCount > 0) throw new ApiError(409, "SCRIPT_HAS_SHOTS", "当前剧本已经进入分镜，不能静默重新生成");

  const project = await getProject(episode.season.projectId);
  const season = project.seasons.find((item) => item.id === episode.seasonId);
  if (!season) throw new ApiError(409, "SEASON_NOT_FOUND", "项目尚未初始化季度");
  const params = project.params as Record<string, unknown>;
  const styleProfile = project.styleProfile;
  const style = styleProfile?.templateName ?? String(params.style ?? "二次元赛璐璐");
  const aspectRatio = styleProfile?.aspectRatio ?? String(params.aspectRatio ?? "9:16");
  const system = await renderPrompt("writer", {
    targetDurationSec: episode.targetDuration,
    style,
    aspectRatio,
  });
  const result = await invokeAI({
    projectId: project.id,
    task: "script_generation",
    schema: writerOutputSchema,
    system,
    input: {
      episodeSnapshot: {
        id: episode.id,
        order: episode.order,
        title: episode.title,
        hook: episode.hook,
        goal: episode.goal,
        conflict: episode.conflict,
        mainPlot: episode.mainPlot,
        cliffhanger: episode.cliffhanger,
      },
      seasonPlan: {
        arc: season.arc,
        characterGrowth: season.characterGrowth,
        foreshadowings: season.foreshadowings,
        episodes: season.episodes.map((item) => ({
          order: item.order,
          title: item.title,
          hook: item.hook,
          goal: item.goal,
          conflict: item.conflict,
          mainPlot: item.mainPlot,
          cliffhanger: item.cliffhanger,
        })),
      },
      relatedCharacters: project.characters
        .filter((character) => character.role !== "supporting" || episode.title.includes(character.name) || episode.mainPlot.includes(character.name))
        .slice(0, 8)
        .map((character) => ({ id: character.id, name: character.name, identity: character.identity, role: character.role, personality: character.personality, goal: character.goal })),
      availableLocations: project.locations.slice(0, 20).map((location) => ({ id: location.id, name: location.name, description: location.description })),
      styleProfile: { templateName: style, texture: styleProfile?.texture ?? "", colorLighting: styleProfile?.colorLighting ?? "", composition: styleProfile?.composition ?? "", aspectRatio },
      targetDurationSec: episode.targetDuration,
    },
    contextRefs: [{ type: "episode", id: episode.id, version: episode.updatedAt.toISOString() }, { type: "season", id: season.id, version: season.updatedAt.toISOString() }],
    hints: { temperature: 0.35, maxTokens: 7000 },
    versions: writerVersions,
  });

  const charactersByName = new Map(project.characters.map((character) => [character.name, character.id]));
  const locationsByName = new Map(project.locations.map((location) => [location.name, location.id]));
  const warnings = [...result.data.warnings];
  const persisted = await prisma.$transaction(async (tx) => {
    const current = await tx.episode.findUniqueOrThrow({
      where: { id: episode.id },
      include: { scenes: { where: { deletedAt: null }, include: { shots: { where: { deletedAt: null }, orderBy: { order: "asc" } }, }, orderBy: { order: "asc" } } },
    });
    const activeScenes = current.scenes as SceneRecord[];
    if (current.contentStatus === "locked") throw new ApiError(409, "EPISODE_LOCKED", "分集已锁定，无法生成剧本");
    const generatedOrders = new Set(result.data.scenes.map((scene) => scene.order));
    const maxOrder = Math.max(activeScenes.length, result.data.scenes.length, 0);

    for (const existing of activeScenes) {
      if (!generatedOrders.has(existing.order) && existing.contentStatus !== "locked") {
        await tx.scene.update({ where: { id: existing.id }, data: { deletedAt: new Date(), order: maxOrder + existing.order + 10_000 } });
      }
    }

    for (const generated of result.data.scenes) {
      const characterIds = generated.characters.flatMap((name) => {
        const id = charactersByName.get(name);
        if (!id) warnings.push(unknownReferenceWarning("角色", name));
        return id ? [id] : [];
      });
      const locationId = locationsByName.get(generated.location);
      if (!locationId) warnings.push(unknownReferenceWarning("地点", generated.location));
      const existing = activeScenes.find((scene) => scene.order === generated.order);
      if (!existing) {
        await tx.scene.create({ data: { episodeId: episode.id, order: generated.order, ...scenePatch(generated, characterIds, locationId ?? null) } });
        continue;
      }
      const guarded = lockGuard(existing, scenePatch(generated, characterIds, locationId ?? null));
      if (guarded.rejectedFields.length > 0) warnings.push(`第 ${existing.order} 场景保留锁定字段：${guarded.rejectedFields.join("、")}`);
      if (Object.keys(guarded.allowedFields).length > 0) {
        await tx.scene.update({ where: { id: existing.id }, data: guarded.allowedFields as Prisma.SceneUpdateInput });
      }
    }

    await tx.project.update({ where: { id: project.id }, data: { lastStage: "script" } });
    return tx.episode.findUniqueOrThrow({
      where: { id: episode.id },
      include: { scenes: { where: { deletedAt: null }, include: { shots: { where: { deletedAt: null }, orderBy: { order: "asc" } } }, orderBy: { order: "asc" } } },
    });
  });

  const metrics = sceneMetrics(persisted.scenes);
  return {
    episodeId: episode.id,
    scenes: persisted.scenes,
    metrics,
    warnings: [...new Set(warnings)],
    task: { id: result.taskId, traceId: result.traceId, provider: result.provider, model: result.model, usage: result.usage, promptVersion: writerVersions.prompt },
  };
}

export async function confirmEpisodeScript(episodeId: string, input: unknown) {
  scriptConfirmSchema.parse(input);
  const episode = await episodeWithProject(episodeId);
  if (!episode) throw new ApiError(404, "EPISODE_NOT_FOUND", "分集不存在");
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.episode.findUniqueOrThrow({ where: { id: episodeId }, include: { scenes: { where: { deletedAt: null }, orderBy: { order: "asc" } } } });
    if (current.scenes.length === 0) throw new ApiError(409, "SCRIPT_EMPTY", "请先生成至少一个场景");
    const episodePatch = lockGuard(current, { contentStatus: "confirmed" as const });
    if (episodePatch.rejectedFields.length > 0 && current.contentStatus !== "confirmed") throw new ApiError(409, "EPISODE_LOCKED", "分集已锁定，无法确认剧本");
    if (Object.keys(episodePatch.allowedFields).length > 0) await tx.episode.update({ where: { id: episodeId }, data: episodePatch.allowedFields as Prisma.EpisodeUpdateInput });
    for (const scene of current.scenes) {
      const patch = lockGuard(scene, { contentStatus: "confirmed" as const });
      if (Object.keys(patch.allowedFields).length > 0) await tx.scene.update({ where: { id: scene.id }, data: patch.allowedFields as Prisma.SceneUpdateInput });
    }
    return tx.episode.findUniqueOrThrow({ where: { id: episodeId }, include: { scenes: { where: { deletedAt: null }, orderBy: { order: "asc" } } } });
  });
  return { episodeId, contentStatus: result.contentStatus, sceneCount: result.scenes.length, totalDurationSecEst: result.scenes.reduce((sum, scene) => sum + scene.durationEst, 0) };
}

export async function setSceneLock(sceneId: string, input: unknown) {
  const request = sceneLockSchema.parse(input);
  const scene = await prisma.scene.findFirst({ where: { id: sceneId, deletedAt: null }, include: { episode: { include: { season: true } } } });
  if (!scene) throw new ApiError(404, "SCENE_NOT_FOUND", "场景不存在");
  await getProject(scene.episode.season.projectId);
  const status = request.locked ? "locked" : "confirmed";
  const updated = await prisma.scene.update({ where: { id: sceneId }, data: { contentStatus: status } });
  return { id: updated.id, contentStatus: updated.contentStatus, order: updated.order };
}

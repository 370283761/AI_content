import { Prisma } from "@prisma/client";

import { invokeAI } from "@/src/ai/gateway";
import { renderPrompt } from "@/src/ai/prompts/registry";
import { plannerOutputSchema, plannerRequestSchema, plannerVersions, type PlannerRequest } from "@/src/ai/schemas/planner";
import { getProject } from "@/src/modules/projects/service";
import { lockGuard } from "@/src/modules/versioning/lock-guard";
import { prisma } from "@/src/shared/db/prisma";
import { ApiError } from "@/src/shared/http/api-error";

function snapshot(project: Awaited<ReturnType<typeof getProject>>) {
  const season = project.seasons[0];
  return {
    storyBible: project.storyBible ? {
      logline: project.storyBible.logline,
      theme: project.storyBible.theme,
      tone: project.storyBible.tone,
      worldbuilding: project.storyBible.worldbuilding,
      coreConflict: project.storyBible.coreConflict,
      mainGoal: project.storyBible.mainGoal,
      immutableFacts: project.storyBible.immutableFacts,
    } : {},
    characters: project.characters.map((character) => ({
      name: character.name,
      identity: character.identity,
      role: character.role,
      personality: character.personality,
      goal: character.goal,
      appearance: character.appearance,
      iconicItems: character.iconicItems,
    })),
    projectParams: project.params,
    existingEpisodes: season?.episodes.map((episode) => ({
      id: episode.id,
      order: episode.order,
      title: episode.title,
      contentStatus: episode.contentStatus,
    })) ?? [],
  };
}

export async function generatePlanning(projectId: string, input: unknown = {}) {
  const request = plannerRequestSchema.parse(input) as PlannerRequest;
  const project = await getProject(projectId);
  const season = project.seasons[0];
  if (!season) throw new ApiError(409, "SEASON_NOT_FOUND", "项目尚未初始化季度");

  let targetEpisodeOrder: number | undefined;
  if (request.mode === "single") {
    if (!request.targetEpisodeId) throw new ApiError(400, "TARGET_EPISODE_REQUIRED", "单集重生成需要指定分集");
    const target = season.episodes.find((episode) => episode.id === request.targetEpisodeId);
    if (!target) throw new ApiError(404, "EPISODE_NOT_FOUND", "目标分集不存在");
    targetEpisodeOrder = target.order;
  }

  const params = project.params as Record<string, unknown>;
  const system = await renderPrompt("planner", {
    targetEpisodeLength: Number(params.targetEpisodeLength ?? 60),
    mode: request.mode,
  });
  const result = await invokeAI({
    projectId,
    task: "planning",
    schema: plannerOutputSchema,
    system,
    input: {
      ...snapshot(project),
      mode: request.mode,
      targetEpisodeOrder,
    },
    contextRefs: [{ type: "season", id: season.id, version: season.updatedAt.toISOString() }],
    hints: { temperature: 0.3, maxTokens: 6000 },
    versions: plannerVersions,
  });

  const skippedLockedEpisodeOrders: number[] = [];
  const persisted = await prisma.$transaction(async (tx) => {
    const currentSeason = await tx.season.findUniqueOrThrow({
      where: { id: season.id },
      include: { episodes: { where: { deletedAt: null }, orderBy: { order: "asc" } } },
    });
    const seasonPatch = lockGuard(currentSeason, {
      arc: result.data.season.arc,
      characterGrowth: result.data.season.characterGrowth as Prisma.InputJsonValue,
      foreshadowings: result.data.season.foreshadowings as Prisma.InputJsonValue,
    });
    if (Object.keys(seasonPatch.allowedFields).length > 0) {
      await tx.season.update({ where: { id: currentSeason.id }, data: seasonPatch.allowedFields as Prisma.SeasonUpdateInput });
    }

    for (const planned of result.data.episodes) {
      const existing = currentSeason.episodes.find((episode) => episode.order === planned.order);
      if (existing?.contentStatus === "locked") {
        skippedLockedEpisodeOrders.push(planned.order);
        continue;
      }
      const patch = {
        title: planned.title,
        hook: planned.hook,
        goal: planned.goal,
        conflict: planned.conflict,
        mainPlot: planned.mainPlot,
        cliffhanger: planned.cliffhanger,
        targetDuration: planned.durationSecEst,
      };
      if (existing) {
        const guarded = lockGuard(existing, patch);
        if (Object.keys(guarded.allowedFields).length > 0) {
          await tx.episode.update({ where: { id: existing.id }, data: guarded.allowedFields as Prisma.EpisodeUpdateInput });
        }
      } else if (currentSeason.contentStatus !== "locked") {
        await tx.episode.create({ data: { seasonId: currentSeason.id, order: planned.order, ...patch } });
      }
    }

    await tx.project.update({ where: { id: projectId }, data: { lastStage: "planning" } });
    return tx.season.findUniqueOrThrow({
      where: { id: currentSeason.id },
      include: { episodes: { where: { deletedAt: null }, orderBy: { order: "asc" } } },
    });
  });

  return {
    season: persisted,
    episodes: persisted.episodes,
    consistencyIssues: result.data.consistencyIssues,
    skippedLockedEpisodeOrders,
    task: {
      id: result.taskId,
      traceId: result.traceId,
      provider: result.provider,
      model: result.model,
      usage: result.usage,
      promptVersion: plannerVersions.prompt,
    },
  };
}

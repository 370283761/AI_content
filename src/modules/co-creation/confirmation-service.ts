import { CharacterRole, ContentStatus, Prisma, StoryCertaintyStatus, StoryWorkspacePhase } from "@prisma/client";

import { confirmationResultSchema, type ConfirmationResult } from "@/src/modules/co-creation/confirmation-types";
import { confirmCoCreationSchema } from "@/src/modules/co-creation/schemas";
import { getCoCreationWorkspace } from "@/src/modules/co-creation/service";
import { getProject } from "@/src/modules/projects/service";
import { lockGuard } from "@/src/modules/versioning/lock-guard";
import { ApiError } from "@/src/shared/http/api-error";
import { prisma } from "@/src/shared/db/prisma";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function parseEpisodeSummary(summary: string) {
  const [mainPlot, hookPart] = summary.split("；开场钩子：");
  const [hook, cliffhanger] = (hookPart ?? "").split("；结尾悬念：");
  return { mainPlot, hook: hook ?? "", cliffhanger: cliffhanger ?? "" };
}

function allowedPatch<T extends Record<string, unknown>>(entity: { contentStatus: ContentStatus; lockedFields: Prisma.JsonValue }, patch: T) {
  const guarded = lockGuard(entity, patch);
  if (guarded.rejectedFields.length > 0) {
    throw new ApiError(409, "LOCKED_FIELDS", "共创映射试图修改已锁定内容", { fields: guarded.rejectedFields });
  }
  return guarded.allowedFields;
}

async function existingResult(projectId: string, allowAiAssumptions: boolean): Promise<ConfirmationResult> {
  const project = await getProject(projectId);
  const season = project.seasons[0];
  const episodes = season?.episodes ?? [];
  return confirmationResultSchema.parse({
    projectId,
    phase: "ready",
    allowAiAssumptions,
    unresolved: [],
    mapped: {
      storyBible: project.storyBible ? 1 : 0,
      characters: project.characters.length,
      relationships: project.relationships.length,
      seasons: project.seasons.length,
      episodes: episodes.length,
    },
    ids: {
      storyBibleId: project.storyBible?.id,
      characterIds: project.characters.map((character) => character.id),
      relationshipIds: project.relationships.map((relationship) => relationship.id),
      seasonIds: project.seasons.map((item) => item.id),
      episodeIds: episodes.map((episode) => episode.id),
    },
  });
}

export async function confirmCoCreation(projectId: string, input: unknown) {
  const policy = confirmCoCreationSchema.parse(input);
  const current = await getCoCreationWorkspace(projectId);
  if (current.workspace.phase === StoryWorkspacePhase.ready) return existingResult(projectId, policy.allowAiAssumptions);

  const pendingDecisions = current.workspace.decisions.filter((decision) => decision.status === "pending");
  if (pendingDecisions.length > 0 && !policy.allowAiAssumptions) {
    throw new ApiError(409, "PENDING_DECISIONS", "还有未处理的关键剧情决策，请先回答、延后，或明确允许 AI 暂定", {
      decisionIds: pendingDecisions.map((decision) => decision.id),
    });
  }

  const snapshot = record(current.workspace.analysisSnapshot);
  const confirmedFacts = current.workspace.facts.filter((fact) => fact.status === StoryCertaintyStatus.user_confirmed || (policy.allowAiAssumptions && fact.status === StoryCertaintyStatus.ai_assumed));
  const unresolved = [
    ...current.workspace.facts.filter((fact) => fact.status === StoryCertaintyStatus.open).map((fact) => fact.statement),
    ...current.workspace.nodes.filter((node) => node.status === StoryCertaintyStatus.open).map((node) => node.title),
    ...(!policy.allowAiAssumptions ? current.workspace.nodes.filter((node) => node.status === StoryCertaintyStatus.ai_assumed).map((node) => `AI 暂定：${node.title}`) : []),
  ];
  const characters = Array.isArray(snapshot.characters) ? snapshot.characters.filter((item): item is JsonRecord => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];
  const relationships = Array.isArray(snapshot.relationships) ? snapshot.relationships.filter((item): item is JsonRecord => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];
  const mappedCharacterIds: string[] = [];
  const mappedRelationshipIds: string[] = [];
  const mappedSeasonIds: string[] = [];
  const mappedEpisodeIds: string[] = [];
  let storyBibleId = "";
  let mappedStoryBible = 0;
  let mappedCharacters = 0;
  let mappedRelationships = 0;
  let mappedSeasons = 0;
  let mappedEpisodes = 0;

  await prisma.$transaction(async (tx) => {
    const workspace = await tx.storyWorkspace.findUniqueOrThrow({
      where: { projectId },
      include: { nodes: { orderBy: [{ kind: "asc" }, { order: "asc" }] } },
    });
    const storyBible = await tx.storyBible.findUniqueOrThrow({ where: { projectId } });
    const summary = String(snapshot.summary ?? "");
    const coreConflict = String(snapshot.coreConflict ?? "");
    const sellingPoints = stringArray(snapshot.sellingPoints);
    const immutableFacts = confirmedFacts.map((fact) => fact.statement);
    const biblePatch = allowedPatch(storyBible, {
      logline: summary,
      theme: sellingPoints.join("；"),
      tone: String((current.project.params as JsonRecord).style ?? ""),
      worldbuilding: summary,
      coreConflict,
      mainGoal: String(characters[0]?.goal ?? "查明真相并承担选择的代价"),
      immutableFacts: immutableFacts as Prisma.InputJsonValue,
      fieldSources: {
        logline: "inferred",
        theme: "inferred",
        tone: "source",
        worldbuilding: "inferred",
        coreConflict: "inferred",
        mainGoal: "inferred",
        immutableFacts: confirmedFacts.some((fact) => fact.status === StoryCertaintyStatus.user_confirmed) ? "source" : "inferred",
      } as Prisma.InputJsonValue,
    });
    const updatedBible = await tx.storyBible.update({ where: { projectId }, data: biblePatch as Prisma.StoryBibleUpdateInput });
    storyBibleId = updatedBible.id;
    mappedStoryBible = 1;

    const characterByName = new Map<string, string>();
    for (const character of characters) {
      const name = String(character.name ?? "").trim();
      if (!name) continue;
      const role = ["protagonist", "antagonist", "supporting"].includes(String(character.role)) ? String(character.role) as CharacterRole : CharacterRole.supporting;
      const fieldSources = {
        name: stringArray(character.sourceFacts).length ? "source" : "inferred",
        identity: stringArray(character.sourceFacts).length ? "source" : "inferred",
        personality: stringArray(character.inferredFacts).length ? "inferred" : "source",
        goal: stringArray(character.inferredFacts).length ? "inferred" : "source",
        visualPrompt: "inferred",
      } as Prisma.InputJsonValue;
      const patch = {
        age: character.age ? String(character.age) : null,
        identity: String(character.identity ?? ""),
        role,
        personality: String(character.personality ?? ""),
        goal: String(character.goal ?? ""),
        appearance: { hints: String(character.appearanceHints ?? ""), relations: character.relationHints ?? [] } as Prisma.InputJsonValue,
        visualPrompt: String(character.appearanceHints ?? ""),
        fieldSources,
        contentStatus: ContentStatus.draft,
        deletedAt: null,
      };
      const existing = await tx.character.findUnique({ where: { projectId_name: { projectId, name } } });
      const entity = existing
        ? await tx.character.update({ where: { id: existing.id }, data: allowedPatch(existing, patch) as Prisma.CharacterUpdateInput })
        : await tx.character.create({ data: { projectId, name, ...patch, contentStatus: ContentStatus.draft } });
      characterByName.set(name, entity.id);
      mappedCharacterIds.push(entity.id);
      mappedCharacters += 1;
    }

    for (const relation of relationships) {
      const fromId = characterByName.get(String(relation.from ?? ""));
      const toId = characterByName.get(String(relation.to ?? ""));
      const type = String(relation.type ?? "").trim();
      if (!fromId || !toId || !type) continue;
      const existing = await tx.relationship.findFirst({ where: { projectId, fromId, toId, type } });
      const entity = existing
        ? await tx.relationship.update({ where: { id: existing.id }, data: { strength: 70, trajectory: "由共创决策生成的关系草稿" } })
        : await tx.relationship.create({ data: { projectId, fromId, toId, type, strength: 70, trajectory: "由共创决策生成的关系草稿" } });
      mappedRelationshipIds.push(entity.id);
      mappedRelationships += 1;
    }

    let season = await tx.season.findFirst({ where: { projectId, deletedAt: null }, orderBy: { order: "asc" } });
    const storyNodes = workspace.nodes.filter((node) => node.kind === "story");
    const seasonPatch = allowedPatch(season ?? { contentStatus: ContentStatus.draft, lockedFields: [] }, {
      title: "第一季",
      arc: storyNodes.map((node) => node.summary).join("\n"),
      characterGrowth: characters.map((character) => String(character.goal ?? "")) as Prisma.InputJsonValue,
      foreshadowings: unresolved as Prisma.InputJsonValue,
    });
    if (season) {
      season = await tx.season.update({ where: { id: season.id }, data: seasonPatch as Prisma.SeasonUpdateInput });
    } else {
      season = await tx.season.create({ data: { projectId, order: 1, ...seasonPatch, contentStatus: ContentStatus.draft } });
    }
    mappedSeasonIds.push(season.id);
    mappedSeasons = 1;

    for (const node of workspace.nodes.filter((item) => item.kind === "episode" && (item.status === StoryCertaintyStatus.user_confirmed || policy.allowAiAssumptions))) {
      const parsed = parseEpisodeSummary(node.summary);
      const episodePatch = {
        title: node.title,
        hook: parsed.hook,
        goal: node.dramaticFunction,
        conflict: coreConflict,
        mainPlot: parsed.mainPlot,
        cliffhanger: parsed.cliffhanger,
        targetDuration: Number((current.project.params as JsonRecord).targetEpisodeLength ?? 60),
        deletedAt: null,
      };
      const existing = await tx.episode.findFirst({ where: { seasonId: season.id, order: node.order } });
      const episode = existing
        ? await tx.episode.update({ where: { id: existing.id }, data: allowedPatch(existing, episodePatch) as Prisma.EpisodeUpdateInput })
        : await tx.episode.create({ data: { seasonId: season.id, order: node.order, ...episodePatch, contentStatus: ContentStatus.draft } });
      mappedEpisodeIds.push(episode.id);
      mappedEpisodes += 1;
    }

    await tx.storyWorkspace.update({ where: { id: workspace.id }, data: { phase: StoryWorkspacePhase.ready, versionNo: { increment: 1 } } });
    await tx.project.update({ where: { id: projectId }, data: { lastStage: "setup" } });
  });

  return confirmationResultSchema.parse({
    projectId,
    phase: "ready",
    allowAiAssumptions: policy.allowAiAssumptions,
    unresolved,
    mapped: { storyBible: mappedStoryBible, characters: mappedCharacters, relationships: mappedRelationships, seasons: mappedSeasons, episodes: mappedEpisodes },
    ids: { storyBibleId, characterIds: mappedCharacterIds, relationshipIds: mappedRelationshipIds, seasonIds: mappedSeasonIds, episodeIds: mappedEpisodeIds },
  });
}

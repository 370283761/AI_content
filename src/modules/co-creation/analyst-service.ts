import { Prisma, StoryCertaintyStatus, StoryWorkspacePhase } from "@prisma/client";

import { invokeAI } from "@/src/ai/gateway";
import { renderPrompt } from "@/src/ai/prompts/registry";
import { analystOutputSchema, analystVersions } from "@/src/ai/schemas/analyst";
import { getCoCreationWorkspace } from "@/src/modules/co-creation/service";
import { prisma } from "@/src/shared/db/prisma";

export async function analyzeStory(projectId: string) {
  const current = await getCoCreationWorkspace(projectId);
  const params = current.project.params as Record<string, unknown>;
  const system = await renderPrompt("analyst", {
    genre: current.project.genre,
    targetEpisodeLength: Number(params.targetEpisodeLength ?? 60),
    aspectRatio: String(params.aspectRatio ?? "9:16"),
    style: String(params.style ?? "二次元赛璐璐"),
  });
  const input = {
    sourceKind: current.source.kind,
    sourceContent: current.source.content,
    projectParams: {
      targetEpisodeLength: Number(params.targetEpisodeLength ?? 60),
      aspectRatio: String(params.aspectRatio ?? "9:16"),
      style: String(params.style ?? "二次元赛璐璐"),
    },
  };
  const result = await invokeAI({
    projectId,
    task: "story_analysis",
    schema: analystOutputSchema,
    system,
    input,
    contextRefs: [{ type: "source_document", id: current.source.id, version: current.source.updatedAt.toISOString() }],
    hints: { temperature: 0.2, maxTokens: 5000 },
    versions: analystVersions,
  });

  await prisma.$transaction(async (tx) => {
    const workspace = await tx.storyWorkspace.findUniqueOrThrow({
      where: { projectId },
      include: { facts: { orderBy: { order: "asc" } } },
    });
    const lockedFacts = workspace.facts.filter((fact) => fact.locked);
    const lockedIds = new Set(lockedFacts.map((fact) => fact.id));
    const lockedExternalIds = new Set(lockedFacts.map((fact) => fact.externalId).filter(Boolean));
    await tx.storyFact.deleteMany({ where: { workspaceId: workspace.id, id: { notIn: [...lockedIds] } } });
    await tx.storyDecision.deleteMany({
      where: { workspaceId: workspace.id, status: "pending" },
    });

    let order = 1;
    for (const fact of lockedFacts) {
      await tx.storyFact.update({ where: { id: fact.id }, data: { order } });
      order += 1;
    }
    for (const fact of result.data.confirmedFacts) {
      if (lockedExternalIds.has(fact.id)) continue;
      await tx.storyFact.create({
        data: {
          workspaceId: workspace.id,
          externalId: fact.id,
          category: fact.category,
          statement: fact.statement,
          sourceQuote: fact.sourceQuote,
          status: StoryCertaintyStatus.user_confirmed,
          order: order++,
        },
      });
    }
    for (const fact of result.data.assumedFacts) {
      if (lockedExternalIds.has(fact.id)) continue;
      await tx.storyFact.create({
        data: {
          workspaceId: workspace.id,
          externalId: fact.id,
          category: fact.category,
          statement: fact.statement,
          rationale: fact.rationale,
          status: StoryCertaintyStatus.ai_assumed,
          order: order++,
        },
      });
    }
    for (const question of result.data.openQuestions) {
      if (lockedExternalIds.has(question.id)) continue;
      await tx.storyFact.create({
        data: {
          workspaceId: workspace.id,
          externalId: question.id,
          category: `question_${question.priority}`,
          statement: question.question,
          impact: question.impact,
          status: StoryCertaintyStatus.open,
          order: order++,
        },
      });
    }
    await tx.storyWorkspace.update({
      where: { id: workspace.id },
      data: {
        phase: StoryWorkspacePhase.snapshot,
        analysisSnapshot: result.data as Prisma.InputJsonValue,
        versionNo: { increment: 1 },
      },
    });
  });

  return { ...(await getCoCreationWorkspace(projectId)), task: { id: result.taskId, traceId: result.traceId, provider: result.provider, model: result.model, usage: result.usage } };
}

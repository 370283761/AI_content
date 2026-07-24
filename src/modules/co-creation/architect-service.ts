import { Prisma, StoryCertaintyStatus, StoryWorkspacePhase } from "@prisma/client";

import { invokeAI } from "@/src/ai/gateway";
import { renderPrompt } from "@/src/ai/prompts/registry";
import { architectOutputSchema, architectVersions } from "@/src/ai/schemas/architect";
import { getCoCreationWorkspace } from "@/src/modules/co-creation/service";
import { prisma } from "@/src/shared/db/prisma";
import { ApiError } from "@/src/shared/http/api-error";

export async function generateStoryArchitecture(projectId: string) {
  const current = await getCoCreationWorkspace(projectId);
  if (!current.workspace.analysisSnapshot) {
    throw new ApiError(409, "ANALYSIS_REQUIRED", "请先生成故事理解快照");
  }

  const confirmedFacts = current.workspace.facts.map((fact) => ({
    id: fact.externalId ?? fact.id,
    statement: fact.statement,
    status: fact.status,
  }));
  const decisions = current.workspace.decisions
    .filter((decision) => decision.status !== "pending")
    .map((decision) => ({
      id: decision.id,
      question: decision.question,
      selectedOptionId: decision.selectedOptionId,
      status: decision.status,
      options: decision.options,
    }));
  const system = await renderPrompt("architect", {});
  const result = await invokeAI({
    projectId,
    task: "story_architecture",
    schema: architectOutputSchema,
    system,
    input: { confirmedFacts, decisions, projectParams: current.project.params },
    contextRefs: [{ type: "story_workspace", id: current.workspace.id, version: String(current.workspace.versionNo) }],
    hints: { temperature: 0.3, maxTokens: 5000 },
    versions: architectVersions,
  });

  await prisma.$transaction(async (tx) => {
    const workspace = await tx.storyWorkspace.findUniqueOrThrow({ where: { projectId } });
    await tx.storyNode.deleteMany({ where: { workspaceId: workspace.id, kind: { in: ["story", "episode"] } } });
    for (const node of result.data.nodes) {
      await tx.storyNode.create({
        data: {
          workspaceId: workspace.id,
          kind: "story",
          order: node.order,
          title: node.title,
          summary: node.summary,
          dramaticFunction: node.dramaticFunction,
          status: node.status as StoryCertaintyStatus,
          sourceRefs: node.sourceIds as Prisma.InputJsonValue,
        },
      });
    }
    for (const brief of result.data.episodeBriefs) {
      await tx.storyNode.create({
        data: {
          workspaceId: workspace.id,
          kind: "episode",
          order: brief.order,
          title: brief.title,
          summary: `${brief.coreEvent}；开场钩子：${brief.hook}；结尾悬念：${brief.cliffhanger}`,
          dramaticFunction: brief.dramaticFunction,
          status: brief.status as StoryCertaintyStatus,
          sourceRefs: brief.sourceIds as Prisma.InputJsonValue,
        },
      });
    }
    await tx.storyWorkspace.update({
      where: { id: workspace.id },
      data: { phase: StoryWorkspacePhase.story_map, versionNo: { increment: 1 } },
    });
  });

  return {
    ...(await getCoCreationWorkspace(projectId)),
    unresolved: result.data.unresolved,
    task: { id: result.taskId, traceId: result.traceId, provider: result.provider, model: result.model, usage: result.usage, promptVersion: architectVersions.prompt },
  };
}

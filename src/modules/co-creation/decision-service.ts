import { Prisma, StoryDecisionStatus, StoryWorkspacePhase } from "@prisma/client";

import { invokeAI } from "@/src/ai/gateway";
import { renderPrompt } from "@/src/ai/prompts/registry";
import { decisionOutputSchema, decisionVersions } from "@/src/ai/schemas/decision";
import { getCoCreationWorkspace } from "@/src/modules/co-creation/service";
import { prisma } from "@/src/shared/db/prisma";
import { ApiError } from "@/src/shared/http/api-error";

export async function generateStoryDecisions(projectId: string) {
  const current = await getCoCreationWorkspace(projectId);
  if (!current.workspace.analysisSnapshot) {
    throw new ApiError(409, "ANALYSIS_REQUIRED", "请先生成并校正故事理解快照");
  }

  const previousAnswers = current.workspace.decisions
    .filter((decision) => decision.status !== StoryDecisionStatus.pending)
    .map((decision) => ({
      question: decision.question,
      selectedOptionId: decision.selectedOptionId,
      status: decision.status,
    }));
  const confirmedFacts = current.workspace.facts
    .filter((fact) => fact.status === "user_confirmed")
    .map((fact) => ({ id: fact.id, statement: fact.statement }));
  const system = await renderPrompt("decision", { maxQuestions: 3 });
  const result = await invokeAI({
    projectId,
    task: "story_decisions",
    schema: decisionOutputSchema,
    system,
    input: {
      analysisSnapshot: current.workspace.analysisSnapshot,
      confirmedFacts,
      previousAnswers,
      maxQuestions: 3,
    },
    contextRefs: [{
      type: "story_workspace",
      id: current.workspace.id,
      version: String(current.workspace.versionNo),
    }],
    hints: { temperature: 0.3, maxTokens: 3000 },
    versions: decisionVersions,
  });

  await prisma.$transaction(async (tx) => {
    const workspace = await tx.storyWorkspace.findUniqueOrThrow({
      where: { projectId },
      include: { decisions: { orderBy: { order: "asc" } } },
    });
    const preserved = workspace.decisions.filter((decision) => decision.status !== StoryDecisionStatus.pending);
    await tx.storyDecision.deleteMany({
      where: { workspaceId: workspace.id, status: StoryDecisionStatus.pending },
    });
    let order = preserved.reduce((maximum, decision) => Math.max(maximum, decision.order), 0) + 1;
    for (const decision of result.data.decisions) {
      await tx.storyDecision.create({
        data: {
          workspaceId: workspace.id,
          question: decision.question,
          reason: decision.reason,
          options: decision.options as Prisma.InputJsonValue,
          status: StoryDecisionStatus.pending,
          order: order++,
        },
      });
    }
    await tx.storyWorkspace.update({
      where: { id: workspace.id },
      data: {
        phase: StoryWorkspacePhase.decisions,
        versionNo: { increment: 1 },
      },
    });
  });

  return {
    ...(await getCoCreationWorkspace(projectId)),
    task: {
      id: result.taskId,
      traceId: result.traceId,
      provider: result.provider,
      model: result.model,
      usage: result.usage,
      promptVersion: decisionVersions.prompt,
    },
  };
}

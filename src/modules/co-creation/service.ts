import { Prisma, StoryDecisionStatus, StoryWorkspacePhase } from "@prisma/client";

import {
  updateCoCreationSourceSchema,
  updateStoryDecisionSchema,
  updateStoryFactSchema,
  updateStoryWorkspacePhaseSchema,
} from "@/src/modules/co-creation/schemas";
import { getProject } from "@/src/modules/projects/service";
import { lockGuard } from "@/src/modules/versioning/lock-guard";
import { prisma } from "@/src/shared/db/prisma";
import { ApiError } from "@/src/shared/http/api-error";

const workspaceInclude = {
  facts: { orderBy: { order: "asc" as const } },
  decisions: { orderBy: { order: "asc" as const } },
  nodes: { orderBy: [{ kind: "asc" as const }, { order: "asc" as const }] },
};

async function ensureStoryWorkspace(projectId: string) {
  const project = await getProject(projectId);
  const source = project.sources[0];
  if (!source) throw new ApiError(409, "SOURCE_NOT_FOUND", "项目原始输入不存在");
  const workspace = await prisma.storyWorkspace.upsert({
    where: { projectId },
    update: {},
    create: { projectId, sourceVersionId: source.id },
    include: workspaceInclude,
  });
  return { project, source, workspace };
}

export async function getCoCreationWorkspace(projectId: string) {
  const { project, source, workspace } = await ensureStoryWorkspace(projectId);
  const latestAnalysisTask = await prisma.aITask.findFirst({
    where: { projectId, kind: "story_analysis" },
    orderBy: { createdAt: "desc" },
    include: { attempts: { orderBy: { attemptNo: "asc" } } },
  });
  return {
    project: { id: project.id, name: project.name, genre: project.genre, params: project.params },
    source: { id: source.id, kind: source.kind, content: source.content, contentStatus: source.contentStatus, updatedAt: source.updatedAt },
    workspace,
    latestAnalysisTask: latestAnalysisTask ? {
      id: latestAnalysisTask.id,
      status: latestAnalysisTask.status,
      provider: latestAnalysisTask.provider,
      model: latestAnalysisTask.model,
      promptVersion: latestAnalysisTask.promptVersion,
      schemaVersion: latestAnalysisTask.schemaVersion,
      durationMs: latestAnalysisTask.durationMs,
      retryCount: latestAnalysisTask.retryCount,
      createdAt: latestAnalysisTask.createdAt,
      attempts: latestAnalysisTask.attempts.map((attempt) => ({
        attemptNo: attempt.attemptNo,
        kind: attempt.kind,
        status: attempt.status,
        durationMs: attempt.durationMs,
      })),
    } : null,
  };
}

export async function updateCoCreationSource(projectId: string, input: unknown) {
  const data = updateCoCreationSourceSchema.parse(input);
  const { source, workspace } = await ensureStoryWorkspace(projectId);
  const guarded = lockGuard(source, { content: data.sourceContent });
  if (guarded.rejectedFields.length > 0) {
    throw new ApiError(409, "LOCKED_FIELDS", "原始输入已锁定，无法修改", { fields: guarded.rejectedFields });
  }

  await prisma.$transaction([
    prisma.sourceDocument.update({ where: { id: source.id }, data: guarded.allowedFields }),
    prisma.storyWorkspace.update({
      where: { id: workspace.id },
      data: {
        sourceMarks: data.sourceMarks as Prisma.InputJsonValue,
        phase: StoryWorkspacePhase.input,
        versionNo: { increment: 1 },
      },
    }),
    prisma.project.update({ where: { id: projectId }, data: { lastStage: "co_creation" } }),
  ]);
  return getCoCreationWorkspace(projectId);
}

export async function updateStoryFact(projectId: string, factId: string, input: unknown) {
  const data = updateStoryFactSchema.parse(input);
  const { workspace } = await ensureStoryWorkspace(projectId);
  const fact = await prisma.storyFact.findFirst({ where: { id: factId, workspaceId: workspace.id } });
  if (!fact) throw new ApiError(404, "STORY_FACT_NOT_FOUND", "故事事实不存在");
  if (fact.locked && (data.statement !== undefined || data.status !== undefined)) {
    throw new ApiError(409, "LOCKED_FIELDS", "该故事事实已锁定，只能先解锁", { fields: ["statement", "status"] });
  }
  return prisma.storyFact.update({ where: { id: factId }, data });
}

export async function updateStoryDecision(projectId: string, decisionId: string, input: unknown) {
  const data = updateStoryDecisionSchema.parse(input);
  const { workspace } = await ensureStoryWorkspace(projectId);
  const decision = await prisma.storyDecision.findFirst({ where: { id: decisionId, workspaceId: workspace.id } });
  if (!decision) throw new ApiError(404, "STORY_DECISION_NOT_FOUND", "剧情决策不存在");
  const options = decision.options as Array<{ id?: string; recommended?: boolean }>;
  let selectedOptionId = data.selectedOptionId;
  if (data.status === StoryDecisionStatus.deferred && !selectedOptionId) {
    selectedOptionId = options.find((option) => option.recommended)?.id ?? options[0]?.id ?? null;
  }
  if (selectedOptionId && !options.some((option) => option.id === selectedOptionId)) {
    throw new ApiError(400, "INVALID_DECISION_OPTION", "所选剧情选项不存在");
  }
  if (data.status === StoryDecisionStatus.answered && !selectedOptionId) {
    throw new ApiError(400, "DECISION_OPTION_REQUIRED", "回答剧情决策时必须选择一个选项");
  }
  return prisma.storyDecision.update({ where: { id: decisionId }, data: { status: data.status, selectedOptionId } });
}

export async function updateStoryWorkspacePhase(projectId: string, input: unknown) {
  const data = updateStoryWorkspacePhaseSchema.parse(input);
  const { workspace } = await ensureStoryWorkspace(projectId);
  return prisma.storyWorkspace.update({ where: { id: workspace.id }, data });
}

import { getAITask, listAITasks } from "@/src/modules/ai-tasks/service";

export async function getAILabOverview() {
  const tasks = await listAITasks();
  return tasks.map((task) => ({
    id: task.id,
    projectId: task.projectId,
    projectName: task.project.name,
    kind: task.kind,
    status: task.status,
    provider: task.provider,
    model: task.model,
    agentVersion: task.agentVersion,
    promptVersion: task.promptVersion,
    schemaVersion: task.schemaVersion,
    retryCount: task.retryCount,
    durationMs: task.durationMs,
    costCents: task.costCents,
    createdAt: task.createdAt,
    attemptStatuses: task.attempts.map((attempt) => attempt.status),
  }));
}

export async function getAILabTask(taskId: string) {
  const task = await getAITask(taskId);
  return {
    ...task,
    inputRef: task.inputRef,
    outputRef: task.outputRef,
    attempts: task.attempts,
  };
}

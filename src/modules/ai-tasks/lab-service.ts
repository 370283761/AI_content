import { getAITask, listAITasks } from "@/src/modules/ai-tasks/service";

function routeSource(inputRef: unknown) {
  if (!inputRef || typeof inputRef !== "object" || Array.isArray(inputRef)) return "legacy";
  const execution = (inputRef as Record<string, unknown>).execution;
  if (!execution || typeof execution !== "object" || Array.isArray(execution)) return "legacy";
  const source = (execution as Record<string, unknown>).source;
  return source === "request" || source === "database" || source === "file" ? source : "legacy";
}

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
    routeSource: routeSource(task.inputRef),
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
    routeSource: routeSource(task.inputRef),
    inputRef: task.inputRef,
    outputRef: task.outputRef,
    attempts: task.attempts,
  };
}

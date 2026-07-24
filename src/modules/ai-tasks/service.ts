import { getProject } from "@/src/modules/projects/service";
import { ApiError } from "@/src/shared/http/api-error";
import { prisma } from "@/src/shared/db/prisma";

export async function getAITask(taskId: string) {
  const task = await prisma.aITask.findUnique({ where: { id: taskId }, include: { attempts: { orderBy: { attemptNo: "asc" } } } });
  if (!task) throw new ApiError(404, "AI_TASK_NOT_FOUND", "AI 任务不存在");
  await getProject(task.projectId);
  return task;
}

export async function listAITasks(limit = 50) {
  return prisma.aITask.findMany({
    take: Math.min(Math.max(limit, 1), 100),
    orderBy: { createdAt: "desc" },
    include: {
      project: { select: { id: true, name: true } },
      attempts: { orderBy: { attemptNo: "asc" }, select: { status: true } },
    },
  });
}

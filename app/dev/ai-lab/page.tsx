import { AILabConsole } from "@/src/components/ai-lab-console";
import { getAILabOverview } from "@/src/modules/ai-tasks/lab-service";

export const dynamic = "force-dynamic";

export default async function AILabPage() {
  const tasks = await getAILabOverview();
  return <main className="content standalone-content"><AILabConsole initialTasks={tasks.map((task) => ({ ...task, createdAt: task.createdAt.toISOString() }))} /></main>;
}

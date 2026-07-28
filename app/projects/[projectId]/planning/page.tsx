import { PlanningEditor } from "@/src/components/planning-editor";
import { ProjectShell } from "@/src/components/project-shell";
import { getAISettings } from "@/src/modules/ai-settings/service";
import { getProject } from "@/src/modules/projects/service";

export const dynamic = "force-dynamic";

export default async function PlanningPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const [project, settings] = await Promise.all([getProject(projectId), getAISettings()]);
  const route = settings.routes.planning;
  const provider = settings.providers.find((item) => item.key === route.providerKey);
  const aiRuntime = { provider: provider?.displayName ?? route.providerKey, model: route.model, isMock: provider?.type === "mock" };
  return <ProjectShell projectId={projectId} projectName={project.name}><PlanningEditor aiRuntime={aiRuntime} initialEpisodes={project.seasons[0]?.episodes ?? []} projectId={projectId} /></ProjectShell>;
}

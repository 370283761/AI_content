import { CoCreationCanvas } from "@/src/components/co-creation-canvas";
import { ProjectShell } from "@/src/components/project-shell";
import { getAISettings } from "@/src/modules/ai-settings/service";
import { getCoCreationWorkspace } from "@/src/modules/co-creation/service";

export const dynamic = "force-dynamic";

export default async function CoCreationPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const [data, settings] = await Promise.all([getCoCreationWorkspace(projectId), getAISettings()]);
  const runtime = (task: "story_analysis" | "story_decisions" | "story_architecture") => {
    const route = settings.routes[task];
    const provider = settings.providers.find((item) => item.key === route.providerKey);
    return { provider: provider?.displayName ?? route.providerKey, model: route.model, isMock: provider?.type === "mock" };
  };
  return <ProjectShell projectId={projectId} projectName={data.project.name}><CoCreationCanvas aiRuntimes={{ analysis: runtime("story_analysis"), decisions: runtime("story_decisions"), architecture: runtime("story_architecture") }} initial={data} projectId={projectId} /></ProjectShell>;
}

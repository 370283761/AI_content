import { CoCreationCanvas } from "@/src/components/co-creation-canvas";
import { ProjectShell } from "@/src/components/project-shell";
import { getCoCreationWorkspace } from "@/src/modules/co-creation/service";

export const dynamic = "force-dynamic";

export default async function CoCreationPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const data = await getCoCreationWorkspace(projectId);
  return <ProjectShell projectId={projectId} projectName={data.project.name}><CoCreationCanvas initial={data} projectId={projectId} /></ProjectShell>;
}

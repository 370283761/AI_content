import { redirect } from "next/navigation";

import { getProject } from "@/src/modules/projects/service";

export const dynamic = "force-dynamic";

export default async function ProjectOverview({ params }: { params: Promise<{ projectId: string }> }) {
  const project = await getProject((await params).projectId);
  const episode = project.seasons[0]?.episodes[0];
  const stagePaths: Record<string, string> = {
    co_creation: `/projects/${project.id}/co-creation`, setup: `/projects/${project.id}/setup`, planning: `/projects/${project.id}/planning`,
    script: episode ? `/projects/${project.id}/episodes/${episode.id}/script` : `/projects/${project.id}/planning`,
    shots: episode ? `/projects/${project.id}/episodes/${episode.id}/shots` : `/projects/${project.id}/planning`,
    production: episode ? `/projects/${project.id}/episodes/${episode.id}/production` : `/projects/${project.id}/planning`,
  };
  redirect(stagePaths[project.lastStage] ?? stagePaths.co_creation);
}

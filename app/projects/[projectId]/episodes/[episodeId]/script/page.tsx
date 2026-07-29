import { notFound } from "next/navigation";

import { ProjectShell } from "@/src/components/project-shell";
import { ScriptEditor } from "@/src/components/script-editor";
import { getAISettings } from "@/src/modules/ai-settings/service";
import { getProject } from "@/src/modules/projects/service";

export const dynamic = "force-dynamic";

export default async function ScriptPage({ params }: { params: Promise<{ projectId: string; episodeId: string }> }) {
  const { projectId, episodeId } = await params;
  const [project, settings] = await Promise.all([getProject(projectId), getAISettings()]);
  const episode = project.seasons.flatMap((season) => season.episodes).find((item) => item.id === episodeId);
  if (!episode) notFound();
  const scriptEpisode = {
    id: episode.id,
    title: episode.title,
    targetDuration: episode.targetDuration,
    contentStatus: episode.contentStatus,
    scenes: episode.scenes.map((scene) => ({
      id: scene.id,
      order: scene.order,
      title: scene.title,
      locationId: scene.locationId,
      characterIds: Array.isArray(scene.characterIds) ? scene.characterIds.filter((item): item is string => typeof item === "string") : [],
      timeOfDay: scene.timeOfDay,
      durationEst: scene.durationEst,
      visualDescription: scene.visualDescription,
      actions: Array.isArray(scene.actions) ? scene.actions.filter((item): item is string => typeof item === "string") : [],
      dialogues: Array.isArray(scene.dialogues)
        ? scene.dialogues.filter(
            (item): item is { speaker: string; line: string } =>
              typeof item === "object" && item !== null &&
              "speaker" in item && typeof item.speaker === "string" &&
              "line" in item && typeof item.line === "string",
          )
        : [],
      narration: scene.narration,
      emotionalGoal: scene.emotionalGoal,
      contentStatus: scene.contentStatus,
      lockedFields: Array.isArray(scene.lockedFields) ? scene.lockedFields.filter((item): item is string => typeof item === "string") : [],
      shots: scene.shots,
    })),
  };
  const route = settings.routes.script_generation;
  const provider = settings.providers.find((item) => item.key === route.providerKey);
  const aiRuntime = { provider: provider?.displayName ?? route.providerKey, model: route.model, isMock: provider?.type === "mock" };
  return <ProjectShell projectId={projectId} projectName={project.name}><ScriptEditor aiRuntime={aiRuntime} availableCharacters={project.characters.map((character) => ({ id: character.id, name: character.name }))} availableLocations={project.locations.map((location) => ({ id: location.id, name: location.name }))} initialEpisode={scriptEpisode} projectId={projectId} /></ProjectShell>;
}

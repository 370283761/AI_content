import { AISettingsConsole } from "@/src/components/ai-settings-console";
import { ProjectShell } from "@/src/components/project-shell";
import { getAISettings } from "@/src/modules/ai-settings/service";

export const dynamic = "force-dynamic";

export default async function AISettingsPage() {
  const settings = await getAISettings();

  return (
    <ProjectShell projectName="工作空间设置">
      <AISettingsConsole initialSettings={settings} />
    </ProjectShell>
  );
}

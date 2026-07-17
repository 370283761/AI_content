import Link from "next/link";

const stages = [
  ["co_creation", "1 · AI 共创"],
  ["setup", "2 · 项目设定"],
  ["planning", "3 · 剧集规划"],
  ["script", "4 · 单集剧本"],
  ["shots", "5 · 分镜编辑"],
  ["production", "6 · 生产工作台"],
] as const;

export function StageStepper({ projectId, active, episodeId }: { projectId: string; active: string; episodeId?: string }) {
  return (
    <div className="stepper">
      {stages.map(([key, label]) => {
        let href = `/projects/${projectId}/${key === "co_creation" ? "co-creation" : key === "setup" ? "setup" : "planning"}`;
        if (episodeId && ["script", "shots", "production"].includes(key)) href = `/projects/${projectId}/episodes/${episodeId}/${key}`;
        return <Link className={`step ${key === active ? "active" : ""}`} href={href} key={key}>{label}</Link>;
      })}
    </div>
  );
}

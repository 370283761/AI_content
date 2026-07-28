"use client";

import { BookOpen, Clapperboard, LayoutDashboard, ListVideo, Settings2, Sparkles, Video } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type ProjectShellProps = {
  projectId?: string;
  projectName?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
};

export function ProjectShell({ projectId, projectName, children, actions }: ProjectShellProps) {
  const pathname = usePathname();
  const base = projectId ? `/projects/${projectId}` : "/projects";
  const items = projectId
    ? [
        { href: base, label: "项目概览", icon: LayoutDashboard },
        { href: `${base}/co-creation`, label: "AI 故事共创", icon: Sparkles },
        { href: `${base}/setup`, label: "项目设定", icon: BookOpen },
        { href: `${base}/planning`, label: "剧集规划", icon: ListVideo },
      ]
    : [{ href: "/projects", label: "全部项目", icon: LayoutDashboard }];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/">
          <span className="brand-mark">幕</span>
          <span>幕次 MuCi<small>VIDEO STORY STUDIO</small></span>
        </Link>
        <div className="nav-label">工作空间</div>
        {items.map(({ href, label, icon: Icon }) => (
          <Link className={`nav-item ${pathname === href ? "active" : ""}`} href={href} key={href}>
            <Icon size={17} /> {label}
          </Link>
        ))}
        <Link className={`nav-item ${pathname === "/settings/ai" ? "active" : ""}`} href="/settings/ai">
          <Settings2 size={17} /> 模型设置
        </Link>
        {projectId && (
          <>
            <div className="nav-label">生产阶段</div>
            <div className="nav-item"><Clapperboard size={17} /> 单集剧本</div>
            <div className="nav-item"><Video size={17} /> 分镜与生产</div>
            <div className="nav-item"><Settings2 size={17} /> 项目设置</div>
          </>
        )}
        <div className="sidebar-bottom">M3 · 多 Agent 创作工作流<br />供应商路由 · Prompt · 可追踪执行</div>
      </aside>
      <main className="app-main">
        <header className="app-topbar">
          <div><strong>{projectName ?? "项目空间"}</strong><div className="help">动漫短剧创作工作台</div></div>
          <div className="inline-actions">{actions}<Link className="button secondary small" href="/projects">所有项目</Link></div>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";

type Attempt = {
  attemptNo: number;
  kind: string;
  status: string;
  rawOutput: string | null;
  validationIssues: unknown;
  promptTokens: number;
  outputTokens: number;
  costCents: number;
  durationMs: number;
  error: string | null;
};

type Task = {
  id: string;
  projectId: string;
  projectName: string;
  kind: string;
  status: string;
  provider: string;
  model: string;
  routeSource: string;
  agentVersion: string;
  promptVersion: string;
  schemaVersion: string;
  retryCount: number;
  durationMs: number | null;
  costCents: number;
  createdAt: string;
  attemptStatuses: string[];
};

type Detail = Omit<Task, "projectName" | "attemptStatuses" | "createdAt"> & {
  traceId: string;
  renderedPrompt: string;
  inputRef: unknown;
  outputRef: unknown;
  rawOutput: string | null;
  error: string | null;
  promptTokens: number;
  outputTokens: number;
  finishedAt: string | null;
  attempts: Attempt[];
};

function pretty(value: unknown) {
  if (typeof value === "string") return value;
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function statusLabel(status: string) {
  return ({ success: "成功", failed: "失败", invalid: "校验失败", running: "运行中", pending: "等待中" } as Record<string, string>)[status] ?? status;
}

function routeSourceLabel(source: string) {
  return ({ request: "单次覆盖", database: "工作空间路由", file: "文件回退", legacy: "历史任务" } as Record<string, string>)[source] ?? source;
}

export function AILabConsole({ initialTasks }: { initialTasks: Task[] }) {
  const [tasks] = useState(initialTasks);
  const [selectedId, setSelectedId] = useState(tasks[0]?.id ?? "");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"context" | "prompt" | "output" | "attempts">("context");

  async function selectTask(id: string) {
    setSelectedId(id);
    setLoading(true);
    try {
      const response = await fetch(`/api/dev/ai-lab/tasks/${id}`);
      if (!response.ok) throw new Error("任务读取失败");
      setDetail(await response.json());
    } finally {
      setLoading(false);
    }
  }

  return <div className="ai-lab-shell">
    <div className="page-head"><div><div className="section-kicker">M2.5 · AI 工程实验台</div><h1 className="page-title">Agent Trace Lab</h1><p className="page-copy">用创作者看不见的工程视角，检查最小上下文、版本、结构化输出和修复过程。</p></div><Link className="button secondary small" href="/projects">返回项目</Link></div>
    <div className="ai-lab-grid">
      <aside className="card ai-lab-task-list"><div className="section-title-row"><h2>最近任务</h2><span>{tasks.length} 条</span></div>{tasks.length === 0 ? <div className="empty">还没有 AI 任务记录。</div> : tasks.map((task) => <button className={`ai-task-row ${selectedId === task.id ? "active" : ""}`} key={task.id} onClick={() => void selectTask(task.id)} type="button"><div><strong>{task.kind}</strong><small>{task.projectName} · {task.provider}/{task.model}</small></div><span className={`task-status ${task.status}`}>{statusLabel(task.status)}</span><em>{routeSourceLabel(task.routeSource)} · {task.retryCount ? `修复 ${task.retryCount} 次` : "首次调用"}</em></button>)}</aside>
      <main className="card ai-lab-detail">{!selectedId ? <div className="empty">选择一个任务开始检查。</div> : loading ? <div className="empty">正在读取任务追踪…</div> : !detail ? <div className="empty">选择左侧任务查看 Trace。</div> : <><div className="ai-lab-detail-head"><div><div className="section-kicker">{detail.kind}</div><h2>{detail.agentVersion}</h2><p className="help">Trace {detail.traceId} · {detail.provider} / {detail.model} · {routeSourceLabel(detail.routeSource)}</p></div><span className={`task-status ${detail.status}`}>{statusLabel(detail.status)}</span></div><div className="ai-lab-metrics"><div><b>{detail.durationMs ?? "-"}</b><small>耗时 ms</small></div><div><b>{detail.promptTokens + detail.outputTokens}</b><small>令牌</small></div><div><b>{detail.costCents}</b><small>成本 cents</small></div><div><b>{detail.attempts.length}</b><small>调用次数</small></div></div><div className="ai-lab-versions"><span>Agent <b>{detail.agentVersion}</b></span><span>Prompt <b>{detail.promptVersion}</b></span><span>Schema <b>{detail.schemaVersion}</b></span></div><div className="tabs ai-lab-tabs"><button className={`tab ${tab === "context" ? "active" : ""}`} onClick={() => setTab("context")} type="button">最小上下文</button><button className={`tab ${tab === "prompt" ? "active" : ""}`} onClick={() => setTab("prompt")} type="button">渲染 Prompt</button><button className={`tab ${tab === "output" ? "active" : ""}`} onClick={() => setTab("output")} type="button">结构化输出</button><button className={`tab ${tab === "attempts" ? "active" : ""}`} onClick={() => setTab("attempts")} type="button">修复尝试</button></div>{tab === "context" && <pre className="ai-lab-code">{pretty(detail.inputRef)}</pre>}{tab === "prompt" && <pre className="ai-lab-code">{detail.renderedPrompt || "未记录渲染 Prompt"}</pre>}{tab === "output" && <pre className="ai-lab-code">{pretty(detail.outputRef ?? detail.rawOutput ?? "暂无输出")}</pre>}{tab === "attempts" && <div className="ai-attempt-list">{detail.attempts.map((attempt) => <article className="ai-attempt" key={attempt.attemptNo}><div><strong>Attempt {attempt.attemptNo}</strong><span className={`task-status ${attempt.status}`}>{statusLabel(attempt.status)}</span><small>{attempt.kind} · {attempt.durationMs}ms · {attempt.promptTokens + attempt.outputTokens} tokens</small></div>{attempt.validationIssues != null && <pre className="ai-lab-code compact-code">{pretty(attempt.validationIssues)}</pre>}{attempt.error && <div className="warning">{attempt.error}</div>}<details><summary>查看原始输出</summary><pre className="ai-lab-code compact-code">{attempt.rawOutput ?? "无原始输出"}</pre></details></article>)}</div>}</>}
      </main>
    </div>
  </div>;
}

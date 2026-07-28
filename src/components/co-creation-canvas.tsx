"use client";

import { Check, CircleHelp, Lock, LockOpen, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";

import { AIProviderBadge } from "@/src/components/ai-provider-badge";

type Certainty = "user_confirmed" | "ai_assumed" | "open";
type SourceMarkKind = "must_keep" | "adjustable" | "tentative" | "open";
type SourceMark = { kind: SourceMarkKind; start: number; end: number };
type Fact = { id: string; statement: string; status: Certainty; locked: boolean; sourceQuote?: string | null; rationale?: string | null; impact?: string | null };
type DecisionOption = { id: string; title: string; impact: string; recommended?: boolean };
type Decision = { id: string; question: string; reason: string; options: unknown; selectedOptionId: string | null; status: "pending" | "answered" | "deferred" };
type Node = { id: string; kind: string; title: string; summary: string; dramaticFunction: string; status: Certainty };

type Props = {
  projectId: string;
  aiRuntimes: {
    analysis: { provider: string; model: string; isMock: boolean };
    decisions: { provider: string; model: string; isMock: boolean };
    architecture: { provider: string; model: string; isMock: boolean };
  };
  initial: {
    source: { content: string };
    workspace: {
      phase: "input" | "snapshot" | "decisions" | "story_map" | "ready";
      sourceMarks: unknown;
      analysisSnapshot: unknown;
      facts: Fact[];
      decisions: Decision[];
      nodes: Node[];
    };
    latestAnalysisTask?: { id: string; status: string; promptVersion: string; durationMs?: number | null; retryCount: number } | null;
  };
};

const markLabels: Record<SourceMarkKind, string> = {
  must_keep: "必须保留",
  adjustable: "可以调整",
  tentative: "暂时想法",
  open: "还没想好",
};

const certaintyLabels: Record<Certainty, string> = {
  user_confirmed: "用户确定",
  ai_assumed: "AI 暂定",
  open: "尚未决定",
};

function optionsOf(value: unknown): DecisionOption[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is DecisionOption => {
    if (!item || typeof item !== "object") return false;
    const option = item as Record<string, unknown>;
    return typeof option.id === "string" && typeof option.title === "string" && typeof option.impact === "string";
  });
}

function marksOf(value: unknown): SourceMark[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is SourceMark => {
    if (!item || typeof item !== "object") return false;
    const mark = item as Record<string, unknown>;
    return ["must_keep", "adjustable", "tentative", "open"].includes(String(mark.kind)) && Number.isInteger(mark.start) && Number.isInteger(mark.end);
  });
}

async function request(url: string, init: RequestInit) {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? "操作失败");
  return body;
}

export function CoCreationCanvas({ projectId, aiRuntimes, initial }: Props) {
  const [sourceContent, setSourceContent] = useState(initial.source.content);
  const [activeMark, setActiveMark] = useState<SourceMarkKind>("must_keep");
  const [sourceMarks, setSourceMarks] = useState<SourceMark[]>(marksOf(initial.workspace.sourceMarks));
  const [facts, setFacts] = useState(initial.workspace.facts);
  const [decisions, setDecisions] = useState(initial.workspace.decisions);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [notice, setNotice] = useState("");
  const [analysisState, setAnalysisState] = useState<"idle" | "preparing" | "generating" | "error">("idle");
  const [decisionState, setDecisionState] = useState<"idle" | "generating" | "error">("idle");
  const [expandedFactId, setExpandedFactId] = useState("");
  const [latestTask, setLatestTask] = useState(initial.latestAnalysisTask ?? null);
  const [phase, setPhase] = useState(initial.workspace.phase);
  const [nodes, setNodes] = useState(initial.workspace.nodes);
  const [architectureState, setArchitectureState] = useState<"idle" | "generating" | "error">("idle");
  const [confirmationState, setConfirmationState] = useState<"idle" | "review" | "mapping" | "success" | "error">("idle");
  const [confirmationResult, setConfirmationResult] = useState<{ mapped: { storyBible: number; characters: number; relationships: number; seasons: number; episodes: number }; unresolved: string[] } | null>(null);
  const [mobilePanel, setMobilePanel] = useState<"source" | "story" | "decisions">("source");
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const activeDecision = decisions.find((decision) => decision.status === "pending");
  const completedDecisionCount = decisions.filter((decision) => decision.status !== "pending").length;
  const pendingDecisionCount = decisions.filter((decision) => decision.status === "pending").length;
  const unresolvedItems = [...facts.filter((fact) => fact.status === "open").map((fact) => fact.statement), ...nodes.filter((node) => node.status === "open").map((node) => node.title)];
  const groups = useMemo(() => ({
    user_confirmed: facts.filter((fact) => fact.status === "user_confirmed"),
    ai_assumed: facts.filter((fact) => fact.status === "ai_assumed"),
    open: facts.filter((fact) => fact.status === "open"),
  }), [facts]);

  async function persistSource() {
    return request(`/api/projects/${projectId}/co-creation/source`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sourceContent, sourceMarks }),
    });
  }

  async function saveSource() {
    setSaving("saving");
    setNotice("");
    try {
      await persistSource();
      setSaving("saved");
    } catch (error) {
      setSaving("error");
      setNotice(error instanceof Error ? error.message : "保存失败");
    }
  }

  async function analyze() {
    setNotice("");
    setAnalysisState("preparing");
    try {
      await persistSource();
      setSaving("saved");
      setAnalysisState("generating");
      const result = await request(`/api/projects/${projectId}/co-creation/analyze`, { method: "POST" });
      setFacts(result.workspace.facts);
      setDecisions(result.workspace.decisions);
      setPhase(result.workspace.phase);
      setLatestTask({ ...result.task, status: "success", promptVersion: "analyst@v2", retryCount: 0 });
      setMobilePanel("story");
      setAnalysisState("idle");
      setNotice("理解快照已生成。请逐项检查用户事实、AI 推测和关键缺口。");
    } catch (error) {
      setAnalysisState("error");
      setNotice(error instanceof Error ? `${error.message}。原始想法已保留，可直接重试。` : "AI 理解失败，原始想法已保留。");
    }
  }

  function markSelection() {
    const input = sourceInput.current;
    if (!input || input.selectionStart === input.selectionEnd) {
      setNotice("请先在原始想法中选择一段文字，再添加内容标记。");
      return;
    }
    const next = { kind: activeMark, start: input.selectionStart, end: input.selectionEnd };
    setSourceMarks((current) => [...current.filter((mark) => mark.end <= next.start || mark.start >= next.end), next].sort((a, b) => a.start - b.start));
    setSaving("idle");
    setNotice(`已标记为“${markLabels[activeMark]}”，保存原始想法后持久化。`);
  }

  async function toggleFactLock(fact: Fact) {
    try {
      const updated = await request(`/api/projects/${projectId}/co-creation/facts/${fact.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locked: !fact.locked }),
      });
      setFacts((current) => current.map((item) => item.id === fact.id ? updated : item));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "事实更新失败");
    }
  }

  async function patchFact(fact: Fact, patch: Partial<Pick<Fact, "statement" | "status" | "locked">>) {
    try {
      const updated = await request(`/api/projects/${projectId}/co-creation/facts/${fact.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      setFacts((current) => current.map((item) => item.id === fact.id ? updated : item));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "事实更新失败");
    }
  }

  async function correctFact(fact: Fact) {
    const statement = window.prompt("修正这条理解", fact.statement);
    if (!statement || statement === fact.statement) return;
    await patchFact(fact, { statement, status: "user_confirmed" });
    setNotice("已按你的修正更新为用户确定内容。");
  }

  async function answerDecision(decision: Decision, selectedOptionId: string, status: "answered" | "deferred") {
    try {
      const updated = await request(`/api/projects/${projectId}/co-creation/decisions/${decision.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ selectedOptionId, status }),
      });
      setDecisions((current) => current.map((item) => item.id === decision.id ? updated : item));
      setNotice(status === "deferred" ? "已保留 AI 推荐作为暂定方向，你之后仍可以修改。" : "剧情方向已记录，继续处理下一项关键决策。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "决策保存失败");
    }
  }

  async function generateDecisions() {
    setDecisionState("generating");
    setNotice("");
    try {
      const result = await request(`/api/projects/${projectId}/co-creation/decisions/generate`, { method: "POST" });
      setDecisions(result.workspace.decisions);
      setPhase(result.workspace.phase);
      setDecisionState("idle");
      setMobilePanel("decisions");
      setNotice(result.workspace.decisions.some((decision: Decision) => decision.status === "pending")
        ? "已生成真正影响剧情方向的问题，每个选项都标注了后续影响。"
        : "当前理解快照没有需要追问的高影响缺口。");
    } catch (error) {
      setDecisionState("error");
      setNotice(error instanceof Error ? `${error.message}。已确认事实和历史选择均已保留。` : "关键决策生成失败，可直接重试。");
    }
  }

  async function generateStoryMap() {
    setArchitectureState("generating");
    setNotice("");
    try {
      const result = await request(`/api/projects/${projectId}/co-creation/story-map/generate`, { method: "POST" });
      setNodes(result.workspace.nodes);
      setPhase(result.workspace.phase);
      setArchitectureState("idle");
      setMobilePanel("story");
      setNotice("故事骨架已生成。AI 暂定和未决内容仍保留状态，确认前不会写入详细设定。");
    } catch (error) {
      setArchitectureState("error");
      setNotice(error instanceof Error ? `${error.message}。已有事实和决策不会被覆盖。` : "故事骨架生成失败，可直接重试。");
    }
  }

  async function confirmMapping(allowAiAssumptions: boolean) {
    setConfirmationState("mapping");
    setNotice("");
    try {
      const result = await request(`/api/projects/${projectId}/co-creation/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ allowAiAssumptions }),
      });
      setConfirmationResult(result);
      setPhase(result.phase);
      setConfirmationState("success");
      setNotice("已生成详细设定草稿。AI 暂定和未决项仍显示在来源标记中，可继续人工校正。");
    } catch (error) {
      setConfirmationState("error");
      setNotice(error instanceof Error ? error.message : "确认映射失败，原始共创内容已保留。");
    }
  }

  return (
    <>
      <div className="page-head co-creation-head">
        <div><div className="section-kicker">M2 · AI 故事共创</div><h1 className="page-title">剧情决策画布</h1><p className="page-copy">先表达已有想法，只处理真正改变剧情走向的问题；AI 暂定内容不会冒充你的决定。</p></div>
        <div className="state-legend"><span className="certainty user_confirmed">用户确定</span><span className="certainty ai_assumed">AI 暂定</span><span className="certainty open">尚未决定</span></div>
      </div>
      <div className="co-creation-journey">
        {["input", "snapshot", "decisions", "story_map", "ready"].map((key, index) => { const labels = ["已有想法", "理解快照", "关键决策", "故事骨架", "详细设定"]; const phaseOrder = ["input", "snapshot", "decisions", "story_map", "ready"]; const activeIndex = phaseOrder.indexOf(phase); return <span className={index === activeIndex ? "active" : index < activeIndex ? "done" : ""} key={key}><b>{index < activeIndex ? "✓" : index + 1}</b>{labels[index]}</span>; })}
      </div>
      {notice && <div className="warning co-creation-notice">{notice}</div>}
      <div className="co-mobile-tabs" aria-label="共创画布面板">
        <button className={mobilePanel === "source" ? "active" : ""} onClick={() => setMobilePanel("source")} type="button">原始想法</button>
        <button className={mobilePanel === "story" ? "active" : ""} onClick={() => setMobilePanel("story")} type="button">AI 结构</button>
        <button className={mobilePanel === "decisions" ? "active" : ""} onClick={() => setMobilePanel("decisions")} type="button">当前决策</button>
      </div>
      <div className="co-creation-grid">
        <aside className={`card co-source-panel co-panel-${mobilePanel === "source" ? "active" : "inactive"}`}>
          <div className="section-kicker">你的创作草稿</div>
          <div className="section-title-row"><h2>把想到的部分先说出来</h2><span>{sourceContent.length} 字</span></div>
          <textarea aria-label="原始故事想法" className="textarea co-source-input" onChange={(event) => { setSourceContent(event.target.value); setSourceMarks([]); setSaving("idle"); }} ref={sourceInput} value={sourceContent} />
          <div className="thought-tags" aria-label="内容标记">
            {(Object.keys(markLabels) as SourceMarkKind[]).map((kind) => <button className={`thought ${activeMark === kind ? "active" : ""}`} key={kind} onClick={() => setActiveMark(kind)} type="button">{markLabels[kind]}</button>)}
          </div>
          <button className="button ghost wide" onClick={markSelection} type="button">标记选中文字为“{markLabels[activeMark]}”</button>
          <p className="help">已添加 {sourceMarks.length} 个区间标记。修改原文会清空旧区间，避免标记错位；原文始终独立保存，不会被 AI 覆盖。</p>
          <button className="button secondary wide" disabled={saving === "saving"} onClick={saveSource} type="button">{saving === "saving" ? "保存中…" : saving === "saved" ? "已保存原始想法" : "保存原始想法"}</button>
          <div className="ai-action-runtime"><AIProviderBadge {...aiRuntimes.analysis} /><button className="button wide" disabled={analysisState === "preparing" || analysisState === "generating"} onClick={analyze} type="button"><Sparkles size={15} />{analysisState === "preparing" ? "正在准备上下文…" : analysisState === "generating" ? "AI 正在理解…" : analysisState === "error" ? "重试 AI 理解" : facts.length ? "让 AI 重新理解" : "让 AI 理解这段想法"}</button></div>
        </aside>

        <main className={`card co-story-panel co-panel-${mobilePanel === "story" ? "active" : "inactive"}`}>
          <div className="ai-heading"><span className="ai-orb"><Sparkles size={17} /></span><div><div className="section-kicker">AI 理解与故事结构</div><h2>{nodes.length ? "当前故事骨架" : facts.length ? "我理解的故事是这样" : "等待生成理解快照"}</h2></div>{latestTask && <span className="analysis-version">可校正 · {latestTask.promptVersion.replace("analyst@", "")}</span>}</div>
          {(analysisState === "preparing" || analysisState === "generating") && <div className={`analysis-run ${analysisState}`}><span><Sparkles size={15} /></span><div><strong>{analysisState === "preparing" ? "正在整理最小上下文" : "AnalystAgent 正在生成理解快照"}</strong><small>{analysisState === "preparing" ? "只发送原始想法、项目参数和来源版本" : "结构化输出校验中，失败不会生成半成品事实"}</small></div><b>{analysisState === "preparing" ? "1/2" : "2/2"}</b></div>}
          {facts.length === 0 && nodes.length === 0 ? (
            <div className="co-empty"><Sparkles size={24} /><strong>AI 会先复述它如何理解你的故事</strong><p>这里将分开显示用户明确事实、AI 暂定推测和尚未决定的关键缺口。你校正后，才会进入剧情决策。</p></div>
          ) : (
            <>
              <div className="snapshot-groups">
                {(["user_confirmed", "ai_assumed", "open"] as Certainty[]).map((status) => <section className="snapshot-group" key={status}><div className="group-title"><strong>{certaintyLabels[status]}</strong><small>{groups[status].length} 项</small></div>{groups[status].map((fact) => { const evidence = fact.sourceQuote ? { label: "原文依据", text: fact.sourceQuote } : fact.rationale ? { label: "推断依据", text: fact.rationale } : fact.impact ? { label: "剧情影响", text: fact.impact } : null; return <div className={`fact-row co-fact ${expandedFactId === fact.id ? "expanded" : ""}`} key={fact.id}><button aria-label={fact.locked ? "解锁事实" : "锁定事实"} className={`fact-lock ${fact.locked ? "locked" : ""}`} onClick={() => toggleFactLock(fact)} type="button">{fact.locked ? <Lock size={13} /> : <LockOpen size={13} />}</button><span><b>{fact.statement}</b>{expandedFactId === fact.id && evidence && <small className="fact-evidence"><em>{evidence.label}</em>{evidence.text}</small>}</span><div className="fact-actions">{evidence && <button className="button ghost small" onClick={() => setExpandedFactId(expandedFactId === fact.id ? "" : fact.id)} type="button">{expandedFactId === fact.id ? "收起依据" : "看依据"}</button>}{status === "ai_assumed" && <button className="button ghost small" onClick={() => patchFact(fact, { status: "user_confirmed" })} type="button">采纳</button>}<button className="button ghost small" disabled={fact.locked} onClick={() => correctFact(fact)} type="button">纠正</button></div></div>; })}</section>)}
              </div>
              {nodes.length === 0 && <div className="story-map-cta"><div><strong>准备把理解整理成故事骨架？</strong><p>这一步只生成可审阅草稿，不会直接创建正式分集。</p></div><div className="ai-action-runtime compact"><AIProviderBadge {...aiRuntimes.architecture} /><button className="button" disabled={architectureState === "generating"} onClick={generateStoryMap} type="button"><Sparkles size={14} />{architectureState === "generating" ? "正在整理故事骨架…" : architectureState === "error" ? "重试生成故事骨架" : "生成故事骨架"}</button></div></div>}
              {nodes.length > 0 && <div className="story-node-list">{nodes.map((node, index) => <article className="story-node" key={node.id}><span>{String(index + 1).padStart(2, "0")}</span><div><strong>{node.title}</strong><p>{node.summary}</p><small>{node.dramaticFunction}</small></div><i className={`certainty ${node.status}`}>{certaintyLabels[node.status]}</i></article>)}</div>}
              {nodes.length > 0 && <button className="button ghost wide" disabled={architectureState === "generating"} onClick={generateStoryMap} type="button">{architectureState === "generating" ? "正在重新整理…" : "重新生成故事骨架"}</button>}
              {nodes.length > 0 && phase !== "ready" && <div className="confirmation-panel"><div className="section-kicker">确认边界</div><h3>把共创草稿变成可编辑设定</h3><p>这一步会创建 StoryBible、角色、关系、第一季和分集草稿。不会生成镜头，也不会发送到外部视频平台。</p><div className="confirmation-summary"><span><b>{facts.filter((fact) => fact.status === "user_confirmed").length}</b> 用户确定</span><span><b>{facts.filter((fact) => fact.status === "ai_assumed" || nodes.some((node) => node.status === "ai_assumed")).length}</b> AI 暂定</span><span><b>{unresolvedItems.length + pendingDecisionCount}</b> 尚未决定</span></div>{(unresolvedItems.length > 0 || pendingDecisionCount > 0) && <div className="warning">仍有 {unresolvedItems.length + pendingDecisionCount} 项未决内容。允许 AI 暂定后可以继续，未决内容会保留为待补充。</div>}<div className="inline-actions"><button className="button secondary" disabled={confirmationState === "mapping" || pendingDecisionCount > 0} onClick={() => void confirmMapping(false)} type="button">确认明确内容</button><button className="button" disabled={confirmationState === "mapping"} onClick={() => void confirmMapping(true)} type="button">{confirmationState === "mapping" ? "正在生成草稿…" : "允许 AI 暂定继续"}</button></div></div>}
              {phase === "ready" && <div className="confirmation-success"><strong>详细设定草稿已生成</strong><p>{confirmationResult ? `已生成 ${confirmationResult.mapped.characters} 个角色、${confirmationResult.mapped.episodes} 个分集；${confirmationResult.unresolved.length} 项仍待补充。` : "共创结果已映射为可编辑业务草稿。"}</p><div className="inline-actions"><Link className="button small" href={`/projects/${projectId}/setup`}>查看项目设定</Link><Link className="button secondary small" href={`/projects/${projectId}/planning`}>查看剧集规划</Link></div></div>}
            </>
          )}
        </main>

        <aside className={`card co-decision-panel co-panel-${mobilePanel === "decisions" ? "active" : "inactive"}`}>
          <div className="section-kicker">当前关键决策</div>
          {decisionState === "generating" && <div className="analysis-run generating"><span><Sparkles size={15} /></span><div><strong>DecisionAgent 正在筛选高影响缺口</strong><small>最多生成 3 题，普通细节不会打断你</small></div><b>AI</b></div>}
          {!activeDecision ? (
            <div className="co-empty compact"><CircleHelp size={23} /><strong>{completedDecisionCount ? "这一轮关键决策已处理完成" : "暂时没有需要你回答的问题"}</strong><p>{facts.length ? completedDecisionCount ? "已做出的选择会进入下一步故事骨架；也可以基于剩余缺口再生成一轮。" : "让 AI 从尚未决定的缺口中筛选真正改变剧情方向的问题。" : "理解快照完成后，AI 每轮最多提出 3 个高影响问题。"}</p>{facts.length > 0 && <div className="ai-action-runtime"><AIProviderBadge {...aiRuntimes.decisions} /><button className="button wide" disabled={decisionState === "generating"} onClick={generateDecisions} type="button"><Sparkles size={14} />{decisionState === "generating" ? "正在生成关键决策…" : decisionState === "error" ? "重试生成关键决策" : completedDecisionCount ? "生成下一轮关键决策" : "生成关键决策"}</button></div>}</div>
          ) : (
            <>
              <div className="decision-count">待处理 {decisions.filter((decision) => decision.status === "pending").length} 题 · 已完成 {completedDecisionCount} 题</div>
              <h2>{activeDecision.question}</h2><p className="page-copy">{activeDecision.reason}</p>
              <div className="decision-options">{optionsOf(activeDecision.options).map((option) => <button className={`decision-option ${activeDecision.selectedOptionId === option.id ? "selected" : ""}`} key={option.id} onClick={() => answerDecision(activeDecision, option.id, "answered")} type="button"><span className="radio">{activeDecision.selectedOptionId === option.id ? <Check size={14} /> : null}</span><span><strong>{option.title}{option.recommended && <em>AI 推荐</em>}</strong><small>{option.impact}</small></span></button>)}</div>
              <button className="button ghost wide" onClick={() => { const option = optionsOf(activeDecision.options).find((item) => item.recommended) ?? optionsOf(activeDecision.options)[0]; if (option) void answerDecision(activeDecision, option.id, "deferred"); }} type="button">暂时不决定，使用 AI 推荐</button>
              <button className="button ghost wide" disabled={decisionState === "generating"} onClick={generateDecisions} type="button">重新生成未回答问题</button>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

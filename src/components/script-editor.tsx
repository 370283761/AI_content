"use client";

import { ArrowDown, ArrowUp, GripVertical, Plus, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { AIProviderBadge } from "@/src/components/ai-provider-badge";
import { SaveIndicator } from "@/src/components/save-indicator";
import { StageStepper } from "@/src/components/stage-stepper";
import { useAutoSave } from "@/src/hooks/use-auto-save";

type Scene = { id: string; order: number; title: string; locationId: string | null; characterIds: string[]; timeOfDay: string; durationEst: number; visualDescription: string; actions: string[]; dialogues: Array<{ speaker: string; line: string }>; narration: string; emotionalGoal: string; contentStatus: "draft" | "pending" | "confirmed" | "locked"; lockedFields: string[]; shots: unknown[] };
type Episode = { id: string; title: string; targetDuration: number; contentStatus: "draft" | "pending" | "confirmed" | "locked"; scenes: Scene[] };
type AssetOption = { id: string; name: string };
type AIRuntime = { provider: string; model: string; isMock: boolean };

async function api(url: string, init?: RequestInit) { const response = await fetch(url, init); const result = response.status === 204 ? null : await response.json(); if (!response.ok) throw new Error(result?.error?.message ?? "请求失败"); return result; }

export function ScriptEditor({ projectId, initialEpisode, aiRuntime, availableCharacters, availableLocations }: { projectId: string; initialEpisode: Episode; aiRuntime: AIRuntime; availableCharacters: AssetOption[]; availableLocations: AssetOption[] }) {
  const [scenes, setScenes] = useState(initialEpisode.scenes);
  const [selectedId, setSelectedId] = useState(initialEpisode.scenes[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const [draggedId, setDraggedId] = useState("");
  const [generating, setGenerating] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const router = useRouter();
  const selected = scenes.find((scene) => scene.id === selectedId) ?? null;
  const save = useAutoSave(selected, async (scene) => { if (!scene) return; const body: Partial<Scene> = { ...scene }; delete body.id; delete body.shots; await api(`/api/scenes/${scene.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }, Boolean(selected));

  useEffect(() => { void api(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ lastStage: "script" }) }); }, [projectId]);
  const totals = useMemo(() => ({ duration: scenes.reduce((sum, scene) => sum + scene.durationEst, 0), dialogue: Math.round(scenes.reduce((sum, scene) => sum + scene.dialogues.reduce((words, line) => words + line.line.length, 0), 0) / 4), shots: scenes.reduce((sum, scene) => sum + scene.shots.length, 0) }), [scenes]);
  const selectedLocked = selected?.contentStatus === "locked";

  async function generateScript() {
    setGenerating(true);
    setMessage("");
    try {
      const result = await api(`/api/episodes/${initialEpisode.id}/script/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const nextScenes = (result.scenes as Scene[]).map((scene) => ({ ...scene, shots: scene.shots ?? [], characterIds: scene.characterIds ?? [], lockedFields: scene.lockedFields ?? [], contentStatus: scene.contentStatus ?? "draft" }));
      setScenes(nextScenes);
      setSelectedId(nextScenes[0]?.id ?? "");
      setWarnings(result.warnings ?? []);
      setMessage(`AI 已生成 ${nextScenes.length} 个结构化场景`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "AI 生成失败，请稍后重试");
    } finally {
      setGenerating(false);
    }
  }

  async function addScene(formData: FormData) { try { const scene = await api(`/api/episodes/${initialEpisode.id}/scenes`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: formData.get("title"), timeOfDay: formData.get("timeOfDay"), durationEst: Number(formData.get("durationEst")), visualDescription: "", actions: [], dialogues: [], narration: "", emotionalGoal: "" }) }); setScenes((items) => [...items, { ...scene, shots: [] }]); setSelectedId(scene.id); } catch (error) { setMessage(error instanceof Error ? error.message : "创建失败"); } }
  async function removeScene(scene: Scene) { try { await api(`/api/scenes/${scene.id}`, { method: "DELETE" }); const next = scenes.filter((item) => item.id !== scene.id).map((item,index) => ({...item, order:index+1})); setScenes(next); setSelectedId(next[0]?.id ?? ""); } catch (error) { setMessage(error instanceof Error ? error.message : "删除失败"); } }
  async function splitSelected() { if (!selected || selected.durationEst < 2) return; const title = window.prompt("拆分后新场景标题", `${selected.title}（下半场）`); if (!title) return; try { const firstDuration = Math.floor(selected.durationEst / 2); const created = await api(`/api/scenes/${selected.id}/split`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, durationEst: firstDuration }) }); const next = scenes.map((item)=>item.id===selected.id?{...item,durationEst:firstDuration}:item); next.splice(selected.order,0,{...created,shots:[]}); setScenes(next.map((item,index)=>({...item,order:index+1}))); } catch (error) { setMessage(error instanceof Error ? error.message : "拆分失败"); } }
  async function mergeNext() { if (!selected) return; try { const updated = await api(`/api/scenes/${selected.id}/merge-next`, { method: "POST" }); const next = scenes.filter((item)=>item.order!==selected.order+1).map((item)=>item.id===selected.id?{...item,...updated}:item).map((item,index)=>({...item,order:index+1})); setScenes(next); } catch (error) { setMessage(error instanceof Error ? error.message : "合并失败"); } }
  async function moveScene(scene: Scene, order: number) { if (order < 1 || order > scenes.length) return; try { await api(`/api/scenes/${scene.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ order }) }); const items = scenes.filter((item) => item.id !== scene.id); items.splice(order - 1, 0, scene); setScenes(items.map((item, index) => ({ ...item, order: index + 1 }))); } catch (error) { setMessage(error instanceof Error ? error.message : "排序失败"); } }
  function patch(patchValue: Partial<Scene>) { if (!selected || selectedLocked) return; setScenes((items) => items.map((scene) => scene.id === selected.id ? { ...scene, ...patchValue } : scene)); }
  async function toggleSceneLock() {
    if (!selected) return;
    await save.retry();
    try {
      const result = await api(`/api/scenes/${selected.id}/lock`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ locked: !selectedLocked }) });
      setScenes((items) => items.map((scene) => scene.id === selected.id ? { ...scene, contentStatus: result.contentStatus } : scene));
      setMessage(result.contentStatus === "locked" ? "当前场景已锁定，AI 不会覆盖它" : "当前场景已解锁，可以继续编辑");
    } catch (error) { setMessage(error instanceof Error ? error.message : "更新锁定状态失败"); }
  }
  async function confirmScript() {
    await save.retry();
    try {
      await api(`/api/episodes/${initialEpisode.id}/script/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirmed: true }) });
      router.push(`/projects/${projectId}/episodes/${initialEpisode.id}/shots`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "确认剧本失败"); }
  }

  return <>
    <StageStepper active="script" episodeId={initialEpisode.id} projectId={projectId} />
    <div className="page-head"><div><h1 className="page-title">{initialEpisode.title} · 单集剧本</h1><p className="page-copy">把一集拆成可独立转为镜头的结构化场景。</p></div><div className="inline-actions"><AIProviderBadge {...aiRuntime} /><SaveIndicator retry={save.retry} state={save.state} /><button className="button" disabled={generating} onClick={() => void generateScript()}><Sparkles size={14} />{generating ? "AI 正在生成…" : scenes.length ? "重新生成未锁定场景" : "AI 生成单集剧本"}</button><button className="button secondary" disabled={!selected || selectedLocked || selected.durationEst < 2} onClick={()=>void splitSelected()}>拆分当前场景</button><button className="button secondary" disabled={!selected || selectedLocked || selected.order===scenes.length} onClick={()=>void mergeNext()}>合并下一场</button><button className="button secondary" disabled={!scenes.length} onClick={() => void confirmScript()}>确认剧本并进入分镜</button></div></div>
    {message && <div className="warning" style={{ marginBottom: 14 }}>{message}</div>}
    {warnings.length > 0 && <div className="card script-warning-list" style={{ marginBottom: 14 }}><strong>AI 生成提醒</strong>{warnings.map((warning) => <p key={warning}>{warning}</p>)}</div>}
    <div className="script-layout">
      <aside className="card scene-nav"><strong>场景列表</strong>{scenes.map((scene) => <div className={`scene-sort-item ${draggedId === scene.id ? "dragging" : ""}`} draggable key={scene.id} onDragEnd={() => setDraggedId("")} onDragOver={(event) => event.preventDefault()} onDragStart={() => setDraggedId(scene.id)} onDrop={() => { const dragged = scenes.find((item) => item.id === draggedId); if (dragged && dragged.id !== scene.id) void moveScene(dragged, scene.order); }}><button className={`scene-item ${scene.id === selectedId ? "active" : ""}`} onClick={() => setSelectedId(scene.id)}><strong><GripVertical size={12} /> SC {String(scene.order).padStart(2,"0")} · {scene.title}</strong><span>{scene.durationEst}s · {scene.shots.length} 镜头</span></button><div className="scene-sort-actions"><button disabled={scene.order === 1} onClick={() => void moveScene(scene, scene.order - 1)} type="button"><ArrowUp size={11} /></button><button disabled={scene.order === scenes.length} onClick={() => void moveScene(scene, scene.order + 1)} type="button"><ArrowDown size={11} /></button></div></div>)}<form action={addScene} style={{ borderTop: "1px solid var(--line)", marginTop: 10, paddingTop: 12 }}><div className="field"><input className="input" name="title" placeholder="新场景标题" required /></div><div className="bible-grid"><input className="input" name="timeOfDay" placeholder="时间" /><input className="input" defaultValue="15" name="durationEst" type="number" /></div><button className="button small" style={{ marginTop: 9 }}><Plus size={12} /> 新增场景</button></form></aside>
      <section className="card script-paper">{selected ? <><div className="inline-actions" style={{ justifyContent: "space-between" }}><div className="scene-heading">SC {String(selected.order).padStart(2,"0")} · {selected.title}</div><div className="inline-actions"><span className={`scene-lock-state ${selectedLocked ? "locked" : ""}`}>{selectedLocked ? "已锁定" : "可编辑"}</span><button className="button secondary small" onClick={() => void toggleSceneLock()}>{selectedLocked ? "解锁当前场景" : "锁定当前场景"}</button><button className="button danger small" disabled={selectedLocked} onClick={() => void removeScene(selected)}><Trash2 size={12} /> 删除</button></div></div><div className="bible-grid"><div className="field"><label htmlFor="scene-title">场景标题</label><input className="input" disabled={selectedLocked} id="scene-title" value={selected.title} onChange={(event) => patch({ title: event.target.value })} /></div><div className="field"><label htmlFor="scene-time">时间</label><input className="input" disabled={selectedLocked} id="scene-time" value={selected.timeOfDay} onChange={(event) => patch({ timeOfDay: event.target.value })} /></div></div><div className="field"><label htmlFor="scene-location">地点</label><select className="select" disabled={selectedLocked} id="scene-location" value={selected.locationId ?? ""} onChange={(event) => patch({ locationId: event.target.value || null })}><option value="">未指定地点</option>{availableLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></div><div className="field"><span className="field-label">出场角色</span><div className="scene-character-options">{availableCharacters.length ? availableCharacters.map((character) => <label key={character.id}><input checked={selected.characterIds.includes(character.id)} disabled={selectedLocked} onChange={(event) => patch({ characterIds: event.target.checked ? [...selected.characterIds, character.id] : selected.characterIds.filter((id) => id !== character.id) })} type="checkbox" /> {character.name}</label>) : <small>暂无已确认角色</small>}</div></div><div className="field"><label htmlFor="scene-duration">预计时长（秒）</label><input className="input" disabled={selectedLocked} id="scene-duration" min="0" type="number" value={selected.durationEst} onChange={(event) => patch({ durationEst: Number(event.target.value) })} /></div><div className="field"><label htmlFor="scene-visual">画面描述</label><textarea className="textarea" disabled={selectedLocked} id="scene-visual" value={selected.visualDescription} onChange={(event) => patch({ visualDescription: event.target.value })} /></div><div className="field"><label htmlFor="scene-actions">人物动作（每行一条）</label><textarea className="textarea" disabled={selectedLocked} id="scene-actions" value={selected.actions.join("\n")} onChange={(event) => patch({ actions: event.target.value.split("\n").filter(Boolean) })} /></div><div className="field"><label htmlFor="scene-dialogues">对白（格式：角色：台词）</label><textarea className="textarea" disabled={selectedLocked} id="scene-dialogues" value={selected.dialogues.map((line) => `${line.speaker}：${line.line}`).join("\n")} onChange={(event) => patch({ dialogues: event.target.value.split("\n").filter(Boolean).map((line) => { const [speaker,...content] = line.split(/[：:]/); return { speaker, line: content.join("：") }; }) })} /></div><div className="field"><label htmlFor="scene-narration">旁白</label><textarea className="textarea" disabled={selectedLocked} id="scene-narration" value={selected.narration} onChange={(event) => patch({ narration: event.target.value })} /></div><div className="field"><label htmlFor="scene-emotion">情绪目标</label><textarea className="textarea" disabled={selectedLocked} id="scene-emotion" value={selected.emotionalGoal} onChange={(event) => patch({ emotionalGoal: event.target.value })} /></div></> : <div className="empty"><strong>请选择或创建一个场景</strong><p>可以先让 AI 生成结构化单集剧本，再逐场审阅。</p></div>}</section>
      <aside className="card metrics-panel"><h3 style={{ marginTop: 0 }}>时长估算</h3><div className="metric-grid"><div className="metric"><strong>{initialEpisode.targetDuration}s</strong><span>目标时长</span></div><div className="metric"><strong>{totals.duration}s</strong><span>预计总时长</span></div><div className="metric"><strong>{totals.dialogue}s</strong><span>对白估算</span></div><div className="metric"><strong>{totals.shots || Math.ceil(totals.duration / 5)}</strong><span>建议/已有镜头</span></div></div>{totals.duration > initialEpisode.targetDuration * 1.15 && <div className="warning" style={{ marginTop: 12 }}>预计时长明显超过目标，建议压缩对白或场景。</div>}</aside>
    </div>
  </>;
}

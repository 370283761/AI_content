// PROTOTYPE: M2 UX update for creator control + AI engineering observability.
// Throwaway UI only. State is intentionally in memory.

const initialDraft = `女主林晚在婚礼前发现自己的人生和身份被堂姐苏蔓替换。

我希望第一集从婚礼后台开始，结尾女主拿到关键证据。苏蔓不是纯粹的坏人，但她必须阻止林晚。

整个故事大概是林晚夺回身份，最后却可能主动放弃继承权。我还没想好证据是什么，也没想清楚男主应该起什么作用。`;

const facts = [
  { id: "f1", group: "confirmed", text: "女主林晚的身份被堂姐苏蔓替换", quote: "女主林晚在婚礼前发现自己的人生和身份被堂姐苏蔓替换。", locked: true },
  { id: "f2", group: "confirmed", text: "第一集从婚礼后台开始", quote: "我希望第一集从婚礼后台开始", locked: true },
  { id: "f3", group: "confirmed", text: "第一集结尾获得关键证据", quote: "结尾女主拿到关键证据", locked: false },
  { id: "f4", group: "assumed", text: "苏蔓可能在保护另一个人", rationale: "原文强调她不是纯粹的坏人，但没有说明保护对象。" },
  { id: "f5", group: "assumed", text: "男主可以承担档案入口或证据保管者", rationale: "原文暂未确定男主作用，档案线能连接首集与第二集。" },
  { id: "f6", group: "open", text: "关键证据的具体形式", impact: "会改变第一集的视觉记忆点和第二集的推进方式。" },
  { id: "f7", group: "open", text: "苏蔓阻止林晚的深层原因", impact: "会决定她是灰度盟友，还是长线对手。" },
];

const decisions = [
  {
    id: "evidence", title: "第一集拿到的关键证据是什么？", reason: "需要既能被镜头清楚表现，又能自然引向下一集。", impactNodes: 3,
    options: [
      { id: "certificate", title: "缺角的出生证明", impact: "视觉识别强，首集结尾有物证，但只能证明线索。", recommended: true },
      { id: "recording", title: "母亲留下的录音", impact: "情绪冲击强，但画面表达会依赖声音。" },
      { id: "access", title: "医院档案访问卡", impact: "能自然引出调查线，但首集反转力度较弱。" },
    ],
  },
  {
    id: "suman", title: "苏蔓为什么必须阻止林晚？", reason: "这决定苏蔓是单纯反派，还是可持续发展的灰度角色。", impactNodes: 5,
    options: [
      { id: "protect", title: "她在保护真正的幕后人物", impact: "悬疑空间最大，适合长线反转。" },
      { id: "family", title: "公开真相会毁掉整个家庭", impact: "人物灰度最强，后期有和解可能。", recommended: true },
      { id: "lose", title: "她害怕失去现在的一切", impact: "动机直接易懂，但人物层次相对简单。" },
    ],
  },
  {
    id: "male", title: "男主在第一集承担什么作用？", reason: "只处理会改变推进方式的角色决策，普通细节由 AI 暂定。", impactNodes: 2,
    options: [
      { id: "keeper", title: "证据保管者", impact: "首集动作清晰，方便下一集进入医院档案线。", recommended: true },
      { id: "witness", title: "婚礼现场的目击者", impact: "增加即时冲突，但档案线需要后置。" },
    ],
  },
];

const nodes = [
  { id: 1, title: "身份出现裂缝", summary: "婚礼后台，林晚发现出生信息与家族公开记录不一致。", status: "confirmed", beat: "触发事件", affected: false },
  { id: 2, title: "婚礼前的倒计时", summary: "婚礼完成后继承权将转移，林晚只有四十分钟查明真相。", status: "assumed", beat: "外部压力", affected: true },
  { id: 3, title: "关键证据落地", summary: "证据形式尚未决定，会直接影响首集最后一个镜头。", status: "open", beat: "未决节点", affected: true },
  { id: 4, title: "堂姐的灰度动机", summary: "苏蔓可能不是为了利益，而是在保护一个更大的秘密。", status: "assumed", beat: "人物反转", affected: true },
  { id: 5, title: "重新选择人生", summary: "林晚夺回身份后，可能主动放弃继承权。", status: "confirmed", beat: "人物落点", affected: false },
];

const trace = [
  { agent: "AnalystAgent", status: "success", time: "1.8s", detail: "事实 4 · 推测 2 · 缺口 2" },
  { agent: "DecisionAgent", status: "running", time: "进行中", detail: "最多 3 个高影响问题" },
  { agent: "StoryArchitectAgent", status: "waiting", time: "等待决策", detail: "不会覆盖用户确认内容" },
];

const state = {
  draft: initialDraft,
  mode: "creator",
  phase: "snapshot",
  selectedDecision: 0,
  selectedOption: {},
  lockedFacts: new Set(["f1", "f2"]),
  sourceMark: "must_keep",
  evidenceFact: "",
  aiRun: "idle",
  aiVersion: "v2",
  activeLabTab: "context",
  notice: "",
};

const labels = { confirmed: "用户确定", assumed: "AI 暂定", open: "尚未决定", success: "已完成", running: "生成中", waiting: "等待中" };
const sourceMarks = { must_keep: "必须保留", adjustable: "可以调整", tentative: "暂时想法", open: "还没想好" };

function escapeHtml(value) { return String(value).replace(/[&<>\"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]); }
function statusBadge(status) { return `<span class="status ${status}"><i></i>${labels[status] || status}</span>`; }
function toast(message) { state.notice = message; render(); setTimeout(() => { if (state.notice === message) { state.notice = ""; render(); } }, 2600); }

function header() {
  return `<header class="app-header">
    <div class="brand"><span class="brand-mark">幕</span><div><strong>幕次 MuCi</strong><small>AI 故事共创原型 · M2 UX 更新</small></div></div>
    <div class="project-title"><span>项目</span><strong>婚礼前夜：被替换的人生</strong></div>
    <div class="header-actions"><div class="mode-switch"><button class="${state.mode === "creator" ? "active" : ""}" data-mode="creator">创作者视角</button><button class="${state.mode === "lab" ? "active" : ""}" data-mode="lab">AI 工程视角</button></div><button class="ghost-button" data-action="reset">重置</button></div>
  </header>`;
}

function journey() {
  const steps = [["input", "已有想法"], ["snapshot", "理解快照"], ["decisions", "关键决策"], ["map", "故事骨架"], ["episodes", "详细设定"]];
  const current = steps.findIndex(([key]) => key === state.phase);
  return `<div class="journey">${steps.map(([key, label], index) => `<button class="journey-step ${index === current ? "active" : ""} ${index < current ? "done" : ""}" data-phase="${key}"><span>${index < current ? "✓" : index + 1}</span>${label}</button>`).join("")}</div>`;
}

function sourcePanel() {
  return `<section class="source-editor">
    <div class="section-kicker">创作者输入</div><div class="section-title-row"><h2>把想到的部分先说出来</h2><span>${state.draft.length} 字</span></div>
    <textarea id="draft-input" class="draft-input" rows="10">${escapeHtml(state.draft)}</textarea>
    <div class="thought-tags">${Object.entries(sourceMarks).map(([key, label]) => `<button class="thought ${state.sourceMark === key ? "active" : ""}" data-source-mark="${key}">${label}</button>`).join("")}</div>
    <div class="selection-note"><span class="mini-dot"></span>当前标记：${sourceMarks[state.sourceMark]}<small>选中原文后可归类，AI 不会改写这段输入。</small></div>
    <div class="source-actions"><button class="secondary-button" data-action="mark-selection">标记选中文字</button><button class="primary-button" data-action="analyze"><span>✦</span> 让 AI 重新理解</button></div>
    <div class="source-history"><div><span class="section-kicker">版本</span><strong>原始想法 v3</strong></div><span class="status confirmed"><i></i>已保存 · 只读副本</span></div>
  </section>`;
}

function factRow(fact) {
  const hasEvidence = state.evidenceFact === fact.id;
  const source = fact.quote ? `<div class="evidence"><span>原文依据</span><q>${escapeHtml(fact.quote)}</q></div>` : `<div class="evidence"><span>推断依据</span><q>${escapeHtml(fact.rationale || fact.impact || "来自当前故事缺口分析")}</q></div>`;
  return `<div class="fact-row ${hasEvidence ? "expanded" : ""}"><button class="fact-lock ${state.lockedFacts.has(fact.id) ? "locked" : ""}" data-lock-fact="${fact.id}">${state.lockedFacts.has(fact.id) ? "●" : "○"}</button><span class="fact-copy">${escapeHtml(fact.text)}${hasEvidence ? source : ""}</span><button class="text-button" data-evidence="${fact.id}">${hasEvidence ? "收起依据" : "看依据"}</button></div>`;
}

function snapshotPanel() {
  const groups = [["confirmed", "你已经确定"], ["assumed", "AI 暂时推测"], ["open", "尚未决定"]];
  return `<section class="snapshot-panel">
    <div class="ai-heading"><span class="ai-orb">✦</span><div><div class="section-kicker">AI 理解快照</div><h2>我理解的故事是这样</h2></div><span class="accepted">可校正 · ${state.aiVersion}</span></div>
    <div class="ai-explain"><strong>这次变化</strong><span>AI 先把事实、推测和缺口分开，你只需要审核真正影响剧情的问题。</span><button class="text-button" data-action="show-context">为什么这样理解？</button></div>
    ${state.aiRun !== "idle" ? `<div class="run-banner ${state.aiRun}"><span class="spinner">✦</span><div><strong>${state.aiRun === "assembling" ? "正在整理最小上下文" : "AnalystAgent 正在生成理解快照"}</strong><small>${state.aiRun === "assembling" ? "只发送原始想法和项目参数，不发送整个项目" : "结构化输出校验中，失败会保留原始输入"}</small></div><span>${state.aiRun === "assembling" ? "1/2" : "2/2"}</span></div>` : ""}
    <div class="snapshot-groups">${groups.map(([status, title]) => { const rows = facts.filter((fact) => fact.group === status); return `<article class="snapshot-group"><div class="group-title"><span class="group-icon ${status}">${status === "confirmed" ? "✓" : status === "assumed" ? "✦" : "?"}</span><strong>${title}</strong><small>${rows.length} 项</small></div>${rows.map(factRow).join("")}</article>`; }).join("")}</div>
    <div class="snapshot-actions"><button class="secondary-button" data-action="correct">有理解错误</button><button class="primary-button" data-action="accept-snapshot">理解正确，进入关键决策 →</button></div>
  </section>`;
}

function decisionCard(decision, compact = false) {
  const selected = state.selectedOption[decision.id];
  return `<section class="decision-card ${compact ? "compact" : ""}"><div class="decision-count">关键决策 ${decisions.indexOf(decision) + 1} / ${decisions.length}</div><h2>${decision.title}</h2><p class="decision-reason">${decision.reason}</p><div class="decision-options">${decision.options.map((option) => `<button class="decision-option ${selected === option.id ? "selected" : ""}" data-answer="${decision.id}:${option.id}"><span class="radio">${selected === option.id ? "●" : "○"}</span><span class="option-copy"><strong>${option.title}${option.recommended ? "<em>AI 推荐</em>" : ""}</strong><small>${option.impact}</small></span></button>`).join("")}</div>${selected ? `<div class="impact-preview"><strong>选择后的剧情影响</strong><span>将更新 ${decision.impactNodes} 个故事节点，已确认事实不受影响。</span><button class="text-button" data-action="show-impact">查看影响节点 →</button></div>` : ""}<div class="decision-footer"><button class="text-button" data-action="defer">暂时不决定，使用 AI 推荐</button><button class="primary-button" data-action="next-decision">${state.selectedDecision === decisions.length - 1 ? "生成故事骨架 →" : "确认并看下一题 →"}</button></div></section>`;
}

function storyMap() {
  return `<section class="story-rail"><div class="section-title-row"><div><div class="section-kicker">AI 故事骨架</div><h2>从身份裂缝到重新选择</h2></div><div class="inline-actions"><span class="status assumed"><i></i>3 个节点受决策影响</span><button class="secondary-button small" data-action="expand-node">生成分集简报</button></div></div><div class="rail-nodes">${nodes.map((node, index) => `<article class="rail-node ${node.status} ${node.affected ? "affected" : ""}"><div class="node-top"><span class="node-num">${String(index + 1).padStart(2, "0")}</span>${statusBadge(node.status)}</div><strong>${node.title}</strong><p>${node.summary}</p><small>${node.beat}${node.affected ? " · 待同步" : ""}</small></article>`).join("")}</div><div class="map-note"><span>版本分支</span><strong>当前方向 v2</strong><small>保留 v1，可随时比较或恢复；不会覆盖已经锁定的事实。</small><button class="secondary-button small" data-action="compare">比较 v1 / v2</button></div></section>`;
}

function episodePanel() {
  const routes = [{ n: 1, title: "婚礼前夜", role: "建立悬念", event: "林晚发现身份线索，苏蔓第一次出手阻止。", status: "ready" }, { n: 2, title: "不存在的档案", role: "扩大冲突", event: "林晚追查医院档案，男主首次介入。", status: "draft" }, { n: 3, title: "堂姐的版本", role: "人物反转", event: "苏蔓承认自己知道真相，却拒绝说明原因。", status: "open" }];
  return `<section class="episode-panel"><div class="section-title-row"><div><div class="section-kicker">分集简报</div><h2>先确认每集作用，再生成详细剧本</h2></div><div class="view-toggle"><button class="active">简报</button><button>详细字段</button></div></div><div class="episode-list">${routes.map((episode) => `<article class="episode-route"><div class="episode-number">EP<br><strong>0${episode.n}</strong></div><div class="episode-copy"><div class="episode-heading"><h3>${episode.title}</h3><span>${episode.role}</span></div><p>${episode.event}</p></div><div class="episode-action">${statusBadge(episode.status)}<button class="text-button" data-action="open-episode">展开 →</button></div></article>`).join("")}</div></section>`;
}

function creatorView() {
  const right = state.phase === "decisions" ? decisionCard(decisions[state.selectedDecision], true) : state.phase === "map" || state.phase === "episodes" ? `<section class="decision-card compact completion-card"><div class="completion-mark">✓</div><div class="decision-count">本轮关键决策已完成</div><h2>故事基础已经可以继续展开</h2><p class="decision-reason">${Object.keys(state.selectedOption).length} 个高影响方向已处理。AI 暂定和未决内容仍保留原状态。</p><button class="secondary-button wide" data-action="adjust-decisions">返回调整决策</button><button class="primary-button wide" data-action="confirm-foundation">确认故事基础，进入详细设定 →</button></section>` : decisionCard(decisions[state.selectedDecision], true);
  return `<main class="prototype-main"><div class="variant-intro"><div><span class="variant-key">创作者主流程</span><h1>剧情决策画布</h1><p>保留你的原始想法，由 AI 补齐结构；你只处理真正改变剧情走向的决策。</p></div><div class="state-legend">${statusBadge("confirmed")}${statusBadge("assumed")}${statusBadge("open")}</div></div>${journey()}<div class="change-strip"><strong>交互更新</strong><span>AI 运行状态</span><span>事实依据可展开</span><span>决策影响预览</span><span>版本可回退</span><button class="text-button" data-mode="lab">查看 AI 工程视角 →</button></div><div class="canvas-grid"><aside class="canvas-source">${sourcePanel()}</aside><div class="canvas-story">${state.phase === "map" || state.phase === "episodes" ? storyMap() : snapshotPanel()}${state.phase === "episodes" ? episodePanel() : ""}</div><aside class="canvas-decisions">${right}</aside></div></main>`;
}

function labView() {
  const tabContent = {
    context: `<div class="lab-code"><div class="code-label">INPUT CONTEXT · 1.2KB</div><pre>{
  "sourceContent": "${escapeHtml(state.draft.slice(0, 90))}…",
  "projectParams": { "duration": 60, "style": "二次元赛璐璐" },
  "lockedFacts": ["女主身份", "婚礼后台开场"]
}</pre><div class="context-rule"><strong>最小上下文检查</strong><span>✓ 未发送完整项目数据</span><span>✓ 已带来源版本</span></div></div>`,
    prompt: `<div class="lab-code"><div class="code-label">PROMPT · ANALYST@v2</div><pre>你是短剧故事分析师。
请区分用户明确事实、AI 暂定推测和关键缺口。
缺失信息不得伪装成事实。
必须严格输出 JSON Schema。</pre><div class="prompt-diff"><span class="diff-add">+ 增加“缺失信息不得伪装成事实”</span><span class="diff-note">本次修改原因：上一版本把 AI 推测写成确定事实</span></div></div>`,
    output: `<div class="lab-code"><div class="code-label">STRUCTURED OUTPUT · SCHEMA PASS</div><pre>{
  "confirmedFacts": 4,
  "assumedFacts": 2,
  "openQuestions": 2,
  "issues": []
}</pre><div class="schema-pass">✓ Zod 校验通过 · 未写入已确认业务实体</div></div>`,
    attempts: `<div class="attempt-list"><article><span class="attempt-number">01</span><div><strong>首次输出</strong><p>Schema 失败：assumedFacts 缺少 rationale</p></div><span class="status draft"><i></i>修复</span></article><article><span class="attempt-number">02</span><div><strong>修复重试</strong><p>补充 rationale，保留原始输出用于比较</p></div><span class="status confirmed"><i></i>通过</span></article></div>`,
  };
  return `<main class="prototype-main lab-main"><div class="lab-intro"><div><span class="variant-key lab-key">内部 AI 工程视角</span><h1>同一次创作，如何变成可复盘的 AI 系统</h1><p>这里不改变创作者流程，只把 Prompt、上下文、Agent 交接和失败修复摊开给你看。</p></div><button class="secondary-button" data-mode="creator">返回创作者视角</button></div><div class="lab-summary"><div><span>WORKFLOW RUN</span><strong>婚礼前夜 · RUN-024</strong></div><div><span>总耗时</span><strong>4.6s</strong></div><div><span>成本</span><strong>¥0.08</strong></div><div><span>Schema</span><strong class="good">100%</strong></div></div><div class="lab-layout"><aside class="trace-panel"><div class="panel-heading"><span class="section-kicker">Agent Trace</span><strong>一条故事如何流过多个 Agent</strong></div>${trace.map((item, index) => `<button class="trace-item ${index === 0 ? "active" : ""}" data-trace="${item.agent}"><span class="trace-line"></span><span class="trace-dot ${item.status}">${index + 1}</span><span><strong>${item.agent}</strong><small>${item.detail}</small></span><em>${item.time}</em></button>`).join("")}<div class="trace-contract"><span>交接契约</span><strong>Analyst → Decision</strong><small>只传入已校正事实和高优先级缺口</small></div></aside><section class="lab-detail"><div class="lab-detail-head"><div><span class="section-kicker">AnalystAgent · v2</span><h2>理解快照生成记录</h2></div><button class="primary-button" data-action="replay">重放此任务</button></div><div class="lab-tabs">${[["context", "上下文"], ["prompt", "Prompt"], ["output", "结构化输出"], ["attempts", "修复过程"]].map(([key, label]) => `<button class="${state.activeLabTab === key ? "active" : ""}" data-lab-tab="${key}">${label}</button>`).join("")}</div>${tabContent[state.activeLabTab]}</section><aside class="lab-side"><div class="panel-heading"><span class="section-kicker">可学习的变化</span><strong>这次为什么更好</strong></div><div class="learning-card"><span class="learning-index">01</span><strong>上下文更小</strong><p>只给任务必需的故事输入，减少漂移和成本。</p></div><div class="learning-card"><span class="learning-index">02</span><strong>输出更可控</strong><p>Schema 失败不会写入业务表，修复过程保留。</p></div><div class="learning-card"><span class="learning-index">03</span><strong>结果可比较</strong><p>Prompt v1/v2 都能重放和对比，不靠感觉迭代。</p></div><button class="secondary-button wide" data-action="compare">比较 Prompt v1 / v2</button></aside></div></main>`;
}

function render() {
  document.getElementById("app").innerHTML = `${header()}${state.mode === "creator" ? creatorView() : labView()}`;
  bindEvents();
  if (state.notice) document.getElementById("toast-root").innerHTML = `<div class="toast">${escapeHtml(state.notice)}</div>`;
}

function bindEvents() {
  document.querySelectorAll("[data-mode]").forEach((button) => button.addEventListener("click", () => { state.mode = button.dataset.mode; render(); }));
  document.querySelectorAll("[data-phase]").forEach((button) => button.addEventListener("click", () => { state.phase = button.dataset.phase; render(); }));
  document.querySelectorAll("[data-source-mark]").forEach((button) => button.addEventListener("click", () => { state.sourceMark = button.dataset.sourceMark; render(); }));
  document.querySelectorAll("[data-lock-fact]").forEach((button) => button.addEventListener("click", () => { const id = button.dataset.lockFact; state.lockedFacts.has(id) ? state.lockedFacts.delete(id) : state.lockedFacts.add(id); render(); }));
  document.querySelectorAll("[data-evidence]").forEach((button) => button.addEventListener("click", () => { state.evidenceFact = state.evidenceFact === button.dataset.evidence ? "" : button.dataset.evidence; render(); }));
  document.querySelectorAll("[data-answer]").forEach((button) => button.addEventListener("click", () => { const [decision, option] = button.dataset.answer.split(":"); state.selectedOption[decision] = option; toast("已选择方向，可查看受影响的故事节点"); }));
  document.querySelectorAll("[data-lab-tab]").forEach((button) => button.addEventListener("click", () => { state.activeLabTab = button.dataset.labTab; render(); }));
  const input = document.getElementById("draft-input");
  if (input) input.addEventListener("input", (event) => { state.draft = event.target.value; });
  document.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => action(button.dataset.action)));
}

function action(name) {
  if (name === "analyze") {
    state.aiRun = "assembling"; render();
    setTimeout(() => { state.aiRun = "generating"; render(); }, 850);
    setTimeout(() => { state.aiRun = "idle"; state.phase = "snapshot"; toast("理解快照已生成，可逐条审核 AI 的依据"); }, 1700);
  }
  if (name === "accept-snapshot") { state.phase = "decisions"; toast("理解快照已确认，进入高影响剧情决策"); }
  if (name === "next-decision") { if (state.selectedDecision < decisions.length - 1) state.selectedDecision += 1; else state.phase = "map"; render(); }
  if (name === "defer") { const decision = decisions[state.selectedDecision]; const option = decision.options.find((item) => item.recommended) || decision.options[0]; state.selectedOption[decision.id] = option.id; toast("已采用 AI 推荐，状态保留为 AI 暂定"); }
  if (name === "correct") { toast("进入局部纠正：只修改选中的事实，不重写整份快照"); }
  if (name === "show-context") { state.mode = "lab"; state.activeLabTab = "context"; render(); }
  if (name === "show-impact") { state.phase = "map"; toast("已高亮受当前决策影响的节点"); }
  if (name === "expand-node") { state.phase = "episodes"; toast("已生成分集简报草稿"); }
  if (name === "adjust-decisions") { state.phase = "decisions"; state.selectedDecision = 0; render(); }
  if (name === "confirm-foundation") { toast("故事基础已确认，下一步进入详细设定"); }
  if (name === "compare") { state.mode = "lab"; state.activeLabTab = "prompt"; render(); }
  if (name === "replay") { toast("已创建 RUN-025：使用相同输入重放 AnalystAgent"); }
  if (name === "mark-selection") { toast(`已将当前选中文字标记为“${sourceMarks[state.sourceMark]}”`); }
  if (name === "reset") { Object.assign(state, { draft: initialDraft, mode: "creator", phase: "snapshot", selectedDecision: 0, selectedOption: {}, lockedFacts: new Set(["f1", "f2"]), sourceMark: "must_keep", evidenceFact: "", aiRun: "idle", activeLabTab: "context", notice: "" }); render(); }
}

render();

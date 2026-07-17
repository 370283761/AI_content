// PROTOTYPE: Accepted story decision canvas experience.
// Throwaway UI only. No persistence, model calls, or production error handling.

const initialDraft = `女主林晚在婚礼前发现自己的人生和身份被堂姐苏蔓替换。

我希望第一集从婚礼后台开始，结尾女主拿到关键证据。苏蔓不是纯粹的坏人，但她必须阻止林晚。

整个故事大概是林晚夺回身份，最后却可能主动放弃继承权。我还没想好证据是什么，也没想清楚男主应该起什么作用。`;

const storyNodes = [
  { id: 1, title: "身份出现裂缝", summary: "婚礼后台，林晚发现自己的出生信息与家族公开记录不一致。", status: "confirmed", episode: "EP01", beat: "触发事件" },
  { id: 2, title: "婚礼前的倒计时", summary: "婚礼完成后继承权将正式转移，林晚只有四十分钟查明真相。", status: "assumed", episode: "EP01", beat: "外部压力" },
  { id: 3, title: "堂姐正面阻止", summary: "苏蔓知道林晚正在接近真相，但她似乎也在保护另一个人。", status: "confirmed", episode: "EP01–02", beat: "冲突升级" },
  { id: 4, title: "盟友立场摇摆", summary: "男主掌握医院档案入口，却不愿直接交出完整证据。", status: "open", episode: "EP02", beat: "未决支线" },
  { id: 5, title: "身份公开反转", summary: "林晚在家族会议上证明身份，也发现替换事件背后另有原因。", status: "assumed", episode: "EP05", beat: "中段高潮" },
  { id: 6, title: "重新选择人生", summary: "林晚夺回身份后，拒绝按家族规则继承，选择自己的事业。", status: "confirmed", episode: "EP08", beat: "人物落点" },
];

const decisions = [
  {
    id: "deadline",
    title: "为什么林晚必须在婚礼前行动？",
    reason: "这决定第一集是否有足够强的倒计时压力。",
    options: [
      { id: "transfer", title: "继承权将在婚礼后转移", impact: "外部目标清晰，适合60秒短剧节奏。", recommended: true },
      { id: "witness", title: "关键证人婚礼后会被送走", impact: "悬疑和追踪感更强，但需要提前引入证人。" },
      { id: "family", title: "这是家族唯一一次全员到场", impact: "更适合公开反转和群体对峙。" },
    ],
  },
  {
    id: "evidence",
    title: "第一集拿到的关键证据是什么？",
    reason: "它需要既能被镜头清楚表现，又能自然引向下一集。",
    options: [
      { id: "certificate", title: "缺角的出生证明", impact: "视觉识别强，但只能证明线索，不能直接定案。", recommended: true },
      { id: "recording", title: "母亲留下的录音", impact: "情绪冲击强，但画面表达会依赖声音。" },
      { id: "access", title: "医院档案访问卡", impact: "能自然引出第二集调查线，但首集反转力度较弱。" },
    ],
  },
  {
    id: "suman",
    title: "苏蔓为什么必须阻止林晚？",
    reason: "这决定苏蔓是单纯反派，还是可持续发展的灰度角色。",
    options: [
      { id: "protect", title: "她在保护真正的幕后人物", impact: "悬疑空间最大，适合长线反转。" },
      { id: "family", title: "公开真相会毁掉整个家庭", impact: "人物灰度最强，后期有和解可能。", recommended: true },
      { id: "lose", title: "她害怕失去现在的一切", impact: "动机直接易懂，但人物层次相对简单。" },
    ],
  },
];

const episodeRoutes = [
  { n: 1, title: "婚礼前夜", role: "建立悬念", event: "林晚发现身份线索，苏蔓第一次出手阻止。", hook: "镜框后藏着写有林晚名字的出生证明。", cliff: "证明背面出现母亲留下的医院编号。", status: "ready" },
  { n: 2, title: "不存在的档案", role: "扩大冲突", event: "林晚追查医院档案，男主首次介入。", hook: "医院系统显示林晚从未出生。", cliff: "男主拿出一张与她相同的访问卡。", status: "draft" },
  { n: 3, title: "堂姐的版本", role: "人物反转", event: "苏蔓承认自己知道真相，却拒绝说明原因。", hook: "苏蔓主动约林晚见面。", cliff: "苏蔓说：被替换的人不只有你。", status: "open" },
  { n: 4, title: "家族的代价", role: "进入反击", event: "林晚确认父辈共同掩盖了身份事件。", hook: "父亲下令冻结林晚所有权限。", cliff: "母亲留下的视频突然上线。", status: "open" },
];

const snapshotFacts = [
  "女主林晚的身份被堂姐苏蔓替换",
  "第一集从婚礼后台开始",
  "第一集结尾获得关键证据",
  "最终可能主动放弃继承权",
];

const snapshotGuesses = [
  "苏蔓可能受家族压力，并非单纯争夺利益",
  "男主适合承担档案入口或证据保管者",
  "放弃继承权可以成为人物成长的最终表达",
];

const state = {
  draft: initialDraft,
  phase: "snapshot",
  selectedDecision: 0,
  answers: {},
  lockedFacts: new Set([snapshotFacts[0], snapshotFacts[1], snapshotFacts[3]]),
  adoptedGuesses: new Set(),
  expandedNode: 1,
  episode: 1,
  snapshotAccepted: false,
  detailLevel: "brief",
};

function escapeHtml(value) {
  return String(value).replace(/[&<>\"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
}

function toast(message) {
  const root = document.getElementById("toast-root");
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  root.appendChild(node);
  setTimeout(() => node.remove(), 2400);
}

function statusBadge(status) {
  const labels = { confirmed: "用户确定", assumed: "AI 暂定", open: "尚未决定", ready: "可展开", draft: "AI 草案" };
  return `<span class="status ${status}"><i></i>${labels[status] || status}</span>`;
}

function progressSteps(active) {
  const steps = [
    ["input", "已有想法"], ["snapshot", "理解快照"], ["decisions", "关键决策"], ["map", "故事骨架"], ["episodes", "分集展开"],
  ];
  const index = steps.findIndex(([key]) => key === active);
  return `<div class="journey">${steps.map(([key, label], i) => `<button class="journey-step ${i < index ? "done" : ""} ${i === index ? "active" : ""}" data-phase="${key}"><span>${i < index ? "✓" : i + 1}</span>${label}</button>`).join("")}</div>`;
}

function appHeader() {
  return `<header class="app-header">
    <div class="brand"><span class="brand-mark">幕</span><div><strong>幕次 MuCi</strong><small>AI 故事共创原型</small></div></div>
    <div class="project-title"><span>项目</span><strong>婚礼前夜：被替换的人生</strong></div>
    <div class="header-actions"><span class="prototype-label">PROTOTYPE · 无真实 AI</span><button class="ghost-button" data-action="reset">重置体验</button></div>
  </header>`;
}

function sourceEditor(compact = false) {
  return `<section class="source-editor ${compact ? "compact" : ""}">
    <div class="section-kicker">你的创作草稿</div>
    <div class="section-title-row"><h2>把想到的部分先说出来</h2><span>${state.draft.length} 字</span></div>
    <textarea id="draft-input" class="draft-input" ${compact ? 'rows="7"' : 'rows="11"'}>${escapeHtml(state.draft)}</textarea>
    <div class="thought-tags"><span class="thought active">必须保留</span><span class="thought">可以调整</span><span class="thought">暂时想法</span><span class="thought">还没想好</span></div>
    <p class="microcopy">不需要按字段填写。可以混合输入剧情节点、人物关系、结局、对白和未决问题。</p>
    <button class="primary-button wide" data-action="analyze"><span>✦</span> 让 AI 重新理解这段想法</button>
  </section>`;
}

function snapshotPanel() {
  const facts = [...snapshotFacts, ...state.adoptedGuesses];
  const guesses = snapshotGuesses.filter((guess) => !state.adoptedGuesses.has(guess));
  const gaps = ["身份被替换的具体方式", "第一集的关键证据", "苏蔓阻止林晚的深层原因", "男主与身份事件的关系"];
  return `<section class="snapshot-panel">
    <div class="ai-heading"><span class="ai-orb">✦</span><div><div class="section-kicker">AI 理解快照</div><h2>我理解的故事是这样</h2></div>${state.snapshotAccepted ? '<span class="accepted">✓ 已校正</span>' : ""}</div>
    <div class="snapshot-groups">
      <article class="snapshot-group"><div class="group-title"><span class="group-icon confirmed">✓</span><strong>你已经确定</strong><small>${facts.length}项</small></div>${facts.map((fact) => `<div class="fact-row"><button class="fact-lock ${state.lockedFacts.has(fact) ? "locked" : ""}" data-lock-fact="${escapeHtml(fact)}">${state.lockedFacts.has(fact) ? "●" : "○"}</button><span>${fact}</span></div>`).join("")}</article>
      <article class="snapshot-group"><div class="group-title"><span class="group-icon assumed">✦</span><strong>AI 暂时推测</strong><small>${guesses.length}项</small></div>${guesses.length ? guesses.map((fact) => `<div class="fact-row"><span class="mini-dot assumed"></span><span>${fact}</span><button class="text-button" data-adopt-guess="${escapeHtml(fact)}">采纳</button></div>`).join("") : '<p class="empty-note">所有推测都已处理</p>'}</article>
      <article class="snapshot-group"><div class="group-title"><span class="group-icon open">?</span><strong>尚未决定</strong><small>${gaps.length}项</small></div>${gaps.map((fact, index) => `<button class="gap-row" data-decision="${Math.min(index, 2)}"><span>${fact}</span><b>去决定 →</b></button>`).join("")}</article>
    </div>
    <div class="snapshot-actions"><button class="secondary-button" data-action="snapshot-wrong">有理解错误</button><button class="primary-button" data-action="accept-snapshot">${state.snapshotAccepted ? "继续关键决策 →" : "理解正确，继续 →"}</button></div>
  </section>`;
}

function decisionCard(decision, mode = "full") {
  const selected = state.answers[decision.id];
  return `<section class="decision-card ${mode}">
    <div class="decision-count">关键决策 ${decisions.indexOf(decision) + 1} / ${decisions.length}</div>
    <h2>${decision.title}</h2><p class="decision-reason">${decision.reason}</p>
    <div class="decision-options">${decision.options.map((option) => `<button class="decision-option ${selected === option.id ? "selected" : ""}" data-answer="${decision.id}:${option.id}">
      <span class="radio">${selected === option.id ? "●" : "○"}</span><span class="option-copy"><strong>${option.title}${option.recommended ? '<em>AI 推荐</em>' : ""}</strong><small>${option.impact}</small></span>
    </button>`).join("")}</div>
    <div class="decision-footer"><button class="text-button" data-action="defer">暂时不决定，使用 AI 推荐</button><button class="primary-button" data-action="next-decision">${state.selectedDecision === decisions.length - 1 ? "生成故事骨架 →" : "确认并看下一题 →"}</button></div>
  </section>`;
}

function decisionSummary() {
  const answered = Object.keys(state.answers).length;
  const isEpisodes = state.phase === "episodes";
  return `<section class="decision-card side completion-card">
    <div class="completion-mark">✓</div>
    <div class="decision-count">本轮关键决策已完成</div>
    <h2>${isEpisodes ? "故事基础已经可以进入详细设定" : "AI 已按你的选择生成故事骨架"}</h2>
    <p class="decision-reason">${answered} 个高影响方向已处理。AI 暂定和尚未决定的内容仍保留状态，不会被当作用户确认事实。</p>
    <div class="completion-stats"><span><strong>${answered}</strong> 已决定</span><span><strong>${storyNodes.filter((node) => node.status === "assumed").length}</strong> AI 暂定</span><span><strong>${storyNodes.filter((node) => node.status === "open").length}</strong> 尚未决定</span></div>
    <button class="secondary-button wide" data-action="adjust-decisions">返回调整决策</button>
    ${isEpisodes ? '<button class="primary-button wide" data-action="confirm-foundation">确认故事基础，进入详细设定 →</button>' : '<button class="primary-button wide" data-action="expand-node">生成分集简报 →</button>'}
  </section>`;
}

function storyRail() {
  return `<section class="story-rail">
    <div class="section-title-row"><div><div class="section-kicker">当前故事骨架</div><h2>从身份裂缝到重新选择</h2></div><button class="secondary-button small" data-action="expand-node">生成分集简报</button></div>
    <div class="rail-nodes">${storyNodes.map((node, index) => `<button class="rail-node ${node.status} ${state.expandedNode === node.id ? "active" : ""}" data-node="${node.id}"><span class="node-num">${String(index + 1).padStart(2, "0")}</span><span><strong>${node.title}</strong><small>${node.episode} · ${node.beat}</small></span>${statusBadge(node.status)}</button>`).join("")}</div>
  </section>`;
}

function episodePanel() {
  return `<section class="episode-panel">
    <div class="section-title-row"><div><div class="section-kicker">AI 展开的分集路线</div><h2>先确认每集作用，再生成详细剧本</h2></div><div class="view-toggle"><button class="${state.detailLevel === "brief" ? "active" : ""}" data-detail="brief">简报</button><button class="${state.detailLevel === "detail" ? "active" : ""}" data-detail="detail">详细字段</button></div></div>
    <div class="episode-list">${episodeRoutes.map((episode) => `<article class="episode-route ${state.episode === episode.n ? "active" : ""}" data-episode="${episode.n}">
      <div class="episode-number">EP<br><strong>${String(episode.n).padStart(2, "0")}</strong></div><div class="episode-copy"><div class="episode-heading"><h3>${episode.title}</h3><span>${episode.role}</span></div><p>${episode.event}</p>${state.detailLevel === "detail" ? `<dl><dt>开场钩子</dt><dd>${episode.hook}</dd><dt>结尾悬念</dt><dd>${episode.cliff}</dd></dl>` : ""}</div><div class="episode-action">${statusBadge(episode.status)}<button class="text-button" data-action="open-episode">展开 →</button></div>
    </article>`).join("")}</div>
  </section>`;
}

function renderCanvas() {
  const rightPanel = state.phase === "map" || state.phase === "episodes"
    ? decisionSummary()
    : decisionCard(decisions[state.selectedDecision], "side");
  return `${appHeader()}<main class="prototype-main variant-a">
    <div class="variant-intro"><div><span class="variant-key">已确认体验</span><h1>剧情决策画布</h1><p>保留你的原始想法，由 AI 补齐结构，你只处理真正影响剧情走向的决策。</p></div><div class="state-legend">${statusBadge("confirmed")}${statusBadge("assumed")}${statusBadge("open")}</div></div>
    ${progressSteps(state.phase)}
    <div class="canvas-grid">
      <aside class="canvas-source">${sourceEditor(true)}</aside>
      <div class="canvas-story">${state.phase === "input" || state.phase === "snapshot" ? snapshotPanel() : storyRail()}${state.phase === "episodes" ? episodePanel() : ""}</div>
      <aside class="canvas-decisions">${rightPanel}</aside>
    </div>
  </main>`;
}

function render() {
  document.getElementById("app").innerHTML = renderCanvas();
  bindEvents();
}

function bindEvents() {
  document.querySelectorAll("[data-phase]").forEach((button) => button.addEventListener("click", () => { state.phase = button.dataset.phase; render(); }));
  document.querySelectorAll("[data-decision]").forEach((button) => button.addEventListener("click", () => { state.selectedDecision = Number(button.dataset.decision); state.phase = "decisions"; render(); }));
  document.querySelectorAll("[data-answer]").forEach((button) => button.addEventListener("click", () => { const [decision, answer] = button.dataset.answer.split(":"); state.answers[decision] = answer; render(); }));
  document.querySelectorAll("[data-node]").forEach((button) => button.addEventListener("click", () => { state.expandedNode = Number(button.dataset.node); state.phase = "map"; render(); }));
  document.querySelectorAll("[data-episode]").forEach((button) => button.addEventListener("click", () => { state.episode = Number(button.dataset.episode); render(); }));
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => { state.detailLevel = button.dataset.detail; render(); }));
  document.querySelectorAll("[data-lock-fact]").forEach((button) => button.addEventListener("click", () => { const fact = button.dataset.lockFact; state.lockedFacts.has(fact) ? state.lockedFacts.delete(fact) : state.lockedFacts.add(fact); render(); }));
  document.querySelectorAll("[data-adopt-guess]").forEach((button) => button.addEventListener("click", () => { state.adoptedGuesses.add(button.dataset.adoptGuess); toast("已转为用户确认内容"); render(); }));
  const input = document.getElementById("draft-input");
  if (input) input.addEventListener("input", (event) => { state.draft = event.target.value; });

  document.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => handleAction(button.dataset.action)));
}

function handleAction(action) {
  if (action === "analyze") { state.phase = "snapshot"; toast("AI 已重新整理你的创作意图"); render(); }
  if (action === "accept-snapshot") { state.snapshotAccepted = true; state.phase = "decisions"; toast("理解快照已确认"); render(); }
  if (action === "snapshot-wrong") toast("原型示意：正式版本将在这里逐条纠正 AI 理解");
  if (action === "next-decision") { if (state.selectedDecision < decisions.length - 1) state.selectedDecision += 1; else state.phase = "map"; render(); }
  if (action === "defer") { const decision = decisions[state.selectedDecision]; const recommendation = decision.options.find((option) => option.recommended) || decision.options[0]; state.answers[decision.id] = recommendation.id; toast("已采用 AI 推荐，可稍后修改"); handleAction("next-decision"); }
  if (action === "alternative") toast("AI 正在生成一个因果关系不同的走向…");
  if (action === "expand-node") { state.phase = "episodes"; toast("已按故事节点展开分集路线"); render(); }
  if (action === "open-episode") toast("下一层将先生成场景简报，不会直接展示全部字段");
  if (action === "adjust-decisions") { state.selectedDecision = 0; state.phase = "decisions"; render(); }
  if (action === "confirm-foundation") toast("故事基础已确认；正式产品将在这里进入详细设定");
  if (action === "reset") { Object.assign(state, { draft: initialDraft, phase: "snapshot", selectedDecision: 0, answers: {}, lockedFacts: new Set([snapshotFacts[0], snapshotFacts[1], snapshotFacts[3]]), adoptedGuesses: new Set(), expandedNode: 1, episode: 1, snapshotAccepted: false, detailLevel: "brief" }); toast("原型状态已重置"); render(); }
}

render();

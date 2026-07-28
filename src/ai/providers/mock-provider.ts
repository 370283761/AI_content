import type { AIProvider, ProviderRequest, ProviderResponse } from "@/src/ai/types";

export type MockResponder = (request: ProviderRequest) => string | Promise<string>;

function storyAnalysisFixture(request: ProviderRequest) {
  const sourceContent = String(request.input.sourceContent ?? "");
  const firstSentence = sourceContent.split(/[。！？\n]/).map((item) => item.trim()).find(Boolean) ?? "用户提供了一个故事创意";
  const confirmedFacts = [
    { id: "confirmed-1", statement: firstSentence, sourceQuote: firstSentence, category: "plot" },
  ];
  if (sourceContent.includes("婚礼")) confirmedFacts.push({ id: "confirmed-2", statement: "故事包含婚礼场景", sourceQuote: sourceContent.includes("婚礼后台") ? "婚礼后台" : "婚礼", category: "plot" });
  if (sourceContent.includes("放弃继承权")) confirmedFacts.push({ id: "confirmed-3", statement: "主角最终可能主动放弃继承权", sourceQuote: "主动放弃继承权", category: "ending" });
  const names = ["林晚", "苏蔓"].filter((name) => sourceContent.includes(name));
  return {
    summary: `这是一个围绕${sourceContent.includes("身份") ? "身份真相" : "核心秘密"}展开的动漫短剧故事。`,
    confirmedFacts,
    assumedFacts: [{ id: "assumed-1", statement: "对手角色可能有超越个人利益的隐藏动机", rationale: "用户暗示对手并非单纯反派，但没有说明具体原因。", category: "character" }],
    openQuestions: [
      { id: "open-1", question: "推动第一集转折的关键证据是什么？", impact: "会影响首集视觉记忆点和下一集调查方向。", priority: "high" },
      { id: "open-2", question: "阻止主角接近真相的深层原因是什么？", impact: "会决定对手是长线反派还是灰度盟友。", priority: "high" },
    ],
    characters: names.map((name, index) => ({
      name,
      identity: name === "林晚" ? "身份被替换的女主角" : "阻止女主追查真相的堂姐",
      role: index === 0 ? "protagonist" : "antagonist",
      personality: "待用户进一步确认",
      goal: name === "林晚" ? "查明身份真相" : "阻止真相公开",
      appearanceHints: "原文未提供",
      relationHints: names.length > 1 ? [`与${names.find((item) => item !== name)}存在身份冲突`] : [],
      sourceFacts: [sourceContent.includes(name) ? `${name}出现在原始输入中` : ""].filter(Boolean),
      inferredFacts: ["具体性格和视觉特征尚未确认"],
    })),
    relationships: names.length > 1 ? [{ from: names[0], to: names[1], type: "身份冲突的亲属" }] : [],
    coreConflict: sourceContent.includes("身份") ? "主角必须在外部压力下证明被替换的真实身份。" : "主角必须查明秘密并承担公开真相的代价。",
    sellingPoints: ["强开场冲突", "身份反转", "适合短集悬念推进"],
    recommendedStructure: { episodeCount: 8, shotsPerEpisode: [8, 15] },
    issues: sourceContent.length < 30 ? [{ kind: "source_too_brief", message: "原始想法较短，部分人物动机将保持未决。" }] : [],
  };
}

function storyDecisionsFixture(request: ProviderRequest) {
  const snapshot = request.input.analysisSnapshot;
  const openQuestions = snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
    ? (snapshot as Record<string, unknown>).openQuestions
    : [];
  const questions = Array.isArray(openQuestions)
    ? openQuestions.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
  const fallback = [
    { id: "open-evidence", question: "推动第一集转折的关键证据是什么？", impact: "会改变首集视觉记忆点和后续调查方向。" },
    { id: "open-motive", question: "对手阻止主角接近真相的深层原因是什么？", impact: "会决定对手是长线反派还是灰度盟友。" },
  ];
  const previousAnswers = Array.isArray(request.input.previousAnswers)
    ? request.input.previousAnswers.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
  const answeredQuestions = new Set(previousAnswers.map((item) => String(item.question ?? "")));
  const candidates = (questions.length ? questions : previousAnswers.length ? [] : fallback)
    .filter((item) => !answeredQuestions.has(String(item.question ?? "")));

  return {
    decisions: candidates.slice(0, Number(request.input.maxQuestions ?? 3)).map((item, index) => {
      const id = String(item.id ?? `decision-${index + 1}`);
      const question = String(item.question ?? fallback[index % fallback.length].question);
      const impact = String(item.impact ?? fallback[index % fallback.length].impact);
      return {
        id,
        question,
        reason: impact,
        options: [
          {
            id: `${id}-visual-proof`,
            title: "用可拍摄的实物证据推动转折",
            impact: "冲突更直观，首集可以形成明确的视觉钩子和追查目标。",
            recommended: true,
          },
          {
            id: `${id}-testimony`,
            title: "用关键人物证词推动转折",
            impact: "人物关系更复杂，但真相可信度会依赖证人的立场和动机。",
            recommended: false,
          },
          {
            id: `${id}-memory`,
            title: "用主角记忆碎片推动转折",
            impact: "悬疑感更强，但需要后续持续验证，真相揭示节奏会更慢。",
            recommended: false,
          },
        ],
        canDefer: true,
      };
    }),
  };
}

function storyArchitectureFixture(request: ProviderRequest) {
  const facts = Array.isArray(request.input.confirmedFacts) ? request.input.confirmedFacts : [];
  const decisions = Array.isArray(request.input.decisions) ? request.input.decisions : [];
  const sourceIds = [...facts, ...decisions].flatMap((item) => item && typeof item === "object" && "id" in item ? [String((item as { id: unknown }).id)] : []).slice(0, 6);
  return {
    nodes: [
      { order: 1, title: "身份裂缝出现", summary: "主角发现现有身份与关键证据冲突，被迫开始追查。", dramaticFunction: "建立核心冲突与首集钩子", status: "user_confirmed", sourceIds: sourceIds.slice(0, 2) },
      { order: 2, title: "真相代价浮现", summary: "追查让主角面对关系破裂和公开真相的代价。", dramaticFunction: "升级冲突并迫使主角选择", status: "ai_assumed", sourceIds: sourceIds.slice(0, 3) },
      { order: 3, title: "选择与反转", summary: "主角在揭开真相后决定承担新的身份和人生。", dramaticFunction: "完成阶段性反转并留下后续空间", status: "open", sourceIds: sourceIds.slice(0, 1) },
    ],
    episodeBriefs: Array.from({ length: 3 }, (_, index) => ({
      order: index + 1,
      title: [`婚礼前夜的证据`, `谁在替换人生`, `真相的代价`][index],
      dramaticFunction: ["抛出身份冲突", "扩大人物关系压力", "完成阶段性反转"][index],
      coreEvent: ["主角在后台发现关键证据", "主角追查证据并遭遇阻止", "主角公开选择是否夺回身份"][index],
      hook: ["一张被撕掉的出生证明", "证人突然改变证词", "真正的替换者出现在婚礼现场"][index],
      cliffhanger: ["证据指向最亲近的人", "主角发现自己也隐瞒了一段记忆", "新的敌人拿出另一份证明"][index],
      status: index === 0 ? "user_confirmed" : index === 1 ? "ai_assumed" : "open",
      sourceIds: sourceIds.slice(0, Math.min(sourceIds.length, index + 2)),
    })),
    unresolved: ["最终证据的具体形态", "对手的长期动机"],
  };
}

function planningFixture(request: ProviderRequest) {
  const params = request.input.projectParams && typeof request.input.projectParams === "object"
    ? request.input.projectParams as Record<string, unknown>
    : {};
  const duration = Number(params.targetEpisodeLength ?? 60);
  const targetOrder = Number(request.input.targetEpisodeOrder ?? 0);
  const orders = targetOrder > 0 ? [targetOrder] : [1, 2, 3, 4, 5, 6];
  return {
    season: {
      arc: "主角从被动发现身份裂缝，到主动承担公开真相的代价。",
      characterGrowth: ["从怀疑自身身份到确认追查目标", "从独自对抗到学会识别并使用盟友"],
      foreshadowings: ["反复出现的出生证明缺口", "对手早已知道主角真实身份的细节"],
    },
    episodes: orders.map((order) => ({
      order,
      title: [`婚礼前夜的证据`, `谁在替换人生`, `证词反转`, `被隐藏的记忆`, `真相的代价`, `选择新身份`][(order - 1) % 6],
      hook: ["主角在婚礼后台发现一张被撕掉的出生证明。", "唯一证人突然改口，指认主角才是冒名者。", "对手拿出一段不可能存在的监控。", "主角梦见自己亲手签下放弃身份的文件。", "公开真相会让最亲近的人失去一切。", "真正的替换者出现在婚礼现场。"][(order - 1) % 6],
      goal: "找到能验证身份的关键证据并逼近真相。",
      conflict: "对手利用关系和舆论阻止主角继续追查。",
      mainPlot: `主角围绕第${order}个线索展开调查，在压力下确认新的行动方向。`,
      cliffhanger: "关键证据指向主角最信任的人。",
      durationSecEst: duration,
      shotCountEst: Math.max(8, Math.min(15, Math.round(duration / 5))),
    })),
    consistencyIssues: targetOrder === 0 ? [{ kind: "foreshadow_missing", episodeOrder: 6, message: "最终身份选择仍需要用户确认具体代价。" }] : [],
  };
}

function scriptGenerationFixture(request: ProviderRequest) {
  const target = Math.max(15, Number(request.input.targetDurationSec ?? 60));
  const characters = Array.isArray(request.input.relatedCharacters)
    ? request.input.relatedCharacters.filter(
      (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item),
    )
    : [];
  const names = characters.map((item) => String(item.name ?? "")).filter(Boolean);
  const locations = Array.isArray(request.input.availableLocations)
    ? request.input.availableLocations.filter(
      (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item),
    )
    : [];
  const location = String(locations[0]?.name ?? "未指定地点");
  const durations = [Math.floor(target * 0.25), Math.floor(target * 0.45)];
  durations.push(target - durations[0] - durations[1]);
  const protagonist = names[0] ?? "主角";
  const opponent = names[1] ?? "对手";
  const scenes = [
    {
      title: "钩子出现",
      visualDescription: "关键证据突然进入画面。",
      emotionalGoal: "警觉",
      action: `${protagonist}发现异常`,
      dialogue: "这不可能。",
    },
    {
      title: "冲突升级",
      visualDescription: "双方围绕证据正面对峙。",
      emotionalGoal: "压迫",
      action: `${opponent}试图夺走证据`,
      dialogue: "把它交给我。",
    },
    {
      title: "悬念收束",
      visualDescription: "新的线索把矛盾指向更亲近的人。",
      emotionalGoal: "震惊",
      action: `${protagonist}看清证据背面的名字`,
      dialogue: "原来你早就知道。",
    },
  ].map((scene, index) => ({
    order: index + 1,
    title: scene.title,
    location,
    time: index === 2 ? "稍后" : "夜",
    durationSecEst: durations[index],
    characters: names.slice(0, 2),
    visualDescription: scene.visualDescription,
    actions: [scene.action],
    dialogues: [{ speaker: index === 1 ? opponent : protagonist, line: scene.dialogue }],
    narration: "",
    emotionalGoal: scene.emotionalGoal,
  }));

  return {
    scenes,
    metrics: {
      totalDurationSecEst: target,
      dialogueDurationSecEst: Math.max(3, Math.round(target * 0.2)),
      suggestedShotCount: Math.max(8, Math.min(15, Math.round(target / 5))),
    },
    warnings: names.length === 0
      ? ["当前分集没有已确认角色，生成后需要用户补充角色引用。"]
      : [],
  };
}

export class MockProvider implements AIProvider {
  readonly name = "mock";

  constructor(private readonly responder: MockResponder = (request) => JSON.stringify(
    request.task === "story_analysis"
      ? storyAnalysisFixture(request)
      : request.task === "story_decisions"
        ? storyDecisionsFixture(request)
      : request.task === "story_architecture"
          ? storyArchitectureFixture(request)
        : request.task === "planning"
          ? planningFixture(request)
          : request.task === "script_generation"
            ? scriptGenerationFixture(request)
        : request.input,
  )) {}

  async invoke(request: ProviderRequest, signal: AbortSignal): Promise<ProviderResponse> {
    if (signal.aborted) throw signal.reason;
    const content = await this.responder(request);
    if (signal.aborted) throw signal.reason;
    return {
      content,
      model: request.model,
      usage: { promptTokens: 0, outputTokens: 0, costCents: 0 },
    };
  }
}

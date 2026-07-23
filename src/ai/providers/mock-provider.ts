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

export class MockProvider implements AIProvider {
  readonly name = "mock";

  constructor(private readonly responder: MockResponder = (request) => JSON.stringify(request.task === "story_analysis" ? storyAnalysisFixture(request) : request.input)) {}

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

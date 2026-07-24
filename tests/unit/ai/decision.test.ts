import { describe, expect, it } from "vitest";

import { MockProvider } from "@/src/ai/providers/mock-provider";
import { decisionOutputSchema, decisionVersions } from "@/src/ai/schemas/decision";

describe("DecisionAgent contract", () => {
  it("returns at most three high-impact questions with one recommendation each", async () => {
    const provider = new MockProvider();
    const response = await provider.invoke({
      task: "story_decisions",
      model: "mock-structured-v1",
      system: "test",
      input: {
        analysisSnapshot: {
          openQuestions: [
            { id: "evidence", question: "关键证据是什么？", impact: "影响第一集转折" },
            { id: "motive", question: "对手真实动机是什么？", impact: "影响人物关系" },
          ],
        },
        maxQuestions: 3,
      },
      jsonSchema: {},
    }, new AbortController().signal);
    const parsed = decisionOutputSchema.parse(JSON.parse(response.content));

    expect(parsed.decisions).toHaveLength(2);
    expect(parsed.decisions.every((decision) => decision.options.filter((option) => option.recommended).length === 1)).toBe(true);
    expect(parsed.decisions.every((decision) => decision.options.length >= 2 && decision.options.length <= 4)).toBe(true);
    expect(decisionVersions.prompt).toBe("decision@v1");
  });

  it("rejects decisions without exactly one recommended option", () => {
    const result = decisionOutputSchema.safeParse({
      decisions: [{
        id: "d1",
        question: "如何转折？",
        reason: "影响主线",
        canDefer: true,
        options: [
          { id: "a", title: "A", impact: "影响 A", recommended: false },
          { id: "b", title: "B", impact: "影响 B", recommended: false },
        ],
      }],
    });
    expect(result.success).toBe(false);
  });

  it("does not repeat a question already present in previous answers", async () => {
    const provider = new MockProvider();
    const response = await provider.invoke({
      task: "story_decisions",
      model: "mock-structured-v1",
      system: "test",
      input: {
        analysisSnapshot: {
          openQuestions: [
            { id: "evidence", question: "关键证据是什么？", impact: "影响第一集转折" },
            { id: "motive", question: "对手真实动机是什么？", impact: "影响人物关系" },
          ],
        },
        previousAnswers: [{ question: "关键证据是什么？", selectedOptionId: "evidence-a", status: "answered" }],
        maxQuestions: 3,
      },
      jsonSchema: {},
    }, new AbortController().signal);
    const parsed = decisionOutputSchema.parse(JSON.parse(response.content));

    expect(parsed.decisions.map((decision) => decision.question)).toEqual(["对手真实动机是什么？"]);
  });
});

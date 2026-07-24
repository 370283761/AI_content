import { z } from "zod";

const decisionOptionSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().min(1).max(200),
  impact: z.string().min(1).max(1000),
  recommended: z.boolean(),
});

const decisionSchema = z.object({
  id: z.string().min(1).max(100),
  question: z.string().min(1).max(1000),
  reason: z.string().min(1).max(1000),
  options: z.array(decisionOptionSchema).min(2).max(4),
  canDefer: z.boolean(),
}).superRefine((decision, context) => {
  const recommendedCount = decision.options.filter((option) => option.recommended).length;
  if (recommendedCount !== 1) {
    context.addIssue({
      code: "custom",
      path: ["options"],
      message: "每个剧情决策必须且只能有一个推荐项",
    });
  }
});

export const decisionOutputSchema = z.object({
  decisions: z.array(decisionSchema).max(3),
});

export type DecisionOutput = z.infer<typeof decisionOutputSchema>;

export const decisionVersions = {
  agent: "DecisionAgent@2026-07-24",
  prompt: "decision@v1",
  schema: "decision-output@v1",
} as const;

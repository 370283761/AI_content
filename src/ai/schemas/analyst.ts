import { z } from "zod";

const factCategorySchema = z.enum(["plot", "character", "relationship", "ending", "style"]);

export const analystOutputSchema = z.object({
  summary: z.string().min(1),
  confirmedFacts: z.array(z.object({
    id: z.string().min(1),
    statement: z.string().min(1),
    sourceQuote: z.string().min(1),
    category: factCategorySchema,
  })),
  assumedFacts: z.array(z.object({
    id: z.string().min(1),
    statement: z.string().min(1),
    rationale: z.string().min(1),
    category: factCategorySchema,
  })),
  openQuestions: z.array(z.object({
    id: z.string().min(1),
    question: z.string().min(1),
    impact: z.string().min(1),
    priority: z.enum(["high", "medium", "low"]),
  })),
  characters: z.array(z.object({
    name: z.string().min(1),
    age: z.string().optional(),
    identity: z.string(),
    role: z.enum(["protagonist", "antagonist", "supporting"]),
    personality: z.string(),
    goal: z.string(),
    appearanceHints: z.string(),
    relationHints: z.array(z.string()),
    sourceFacts: z.array(z.string()),
    inferredFacts: z.array(z.string()),
  })),
  relationships: z.array(z.object({ from: z.string(), to: z.string(), type: z.string() })),
  coreConflict: z.string(),
  sellingPoints: z.array(z.string()),
  recommendedStructure: z.object({
    episodeCount: z.number().int().min(1),
    shotsPerEpisode: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
  }),
  issues: z.array(z.object({ kind: z.string(), message: z.string() })),
});

export type AnalystOutput = z.infer<typeof analystOutputSchema>;

export const analystVersions = {
  agent: "AnalystAgent@2026-07-23",
  prompt: "analyst@v2",
  schema: "analyst-output@v2",
} as const;

import { z } from "zod";

const consistencyIssueSchema = z.object({
  kind: z.enum([
    "conflict_with_bible",
    "unknown_info_usage",
    "unsourced_prop_or_char",
    "foreshadow_missing",
    "weak_conflict",
  ]),
  episodeOrder: z.number().int().positive(),
  message: z.string().min(1),
});

const episodePlanSchema = z.object({
  order: z.number().int().positive(),
  title: z.string().min(1),
  hook: z.string().min(1),
  goal: z.string().min(1),
  conflict: z.string().min(1),
  mainPlot: z.string().min(1),
  cliffhanger: z.string().min(1),
  durationSecEst: z.number().int().positive(),
  shotCountEst: z.number().int().positive(),
});

export const plannerOutputSchema = z.object({
  season: z.object({
    arc: z.string().min(1),
    characterGrowth: z.array(z.string()),
    foreshadowings: z.array(z.string()),
  }),
  episodes: z.array(episodePlanSchema).min(1),
  consistencyIssues: z.array(consistencyIssueSchema),
});

export type PlannerOutput = z.infer<typeof plannerOutputSchema>;

export const plannerRequestSchema = z.object({
  mode: z.enum(["full", "single"]).default("full"),
  targetEpisodeId: z.string().uuid().optional(),
});

export type PlannerRequest = z.infer<typeof plannerRequestSchema>;

export const plannerVersions = {
  agent: "PlannerAgent@2026-07-24",
  prompt: "planner@v1",
  schema: "planner-output@v1",
} as const;

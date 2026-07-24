import { z } from "zod";

const statusSchema = z.enum(["user_confirmed", "ai_assumed", "open"]);
const nodeSchema = z.object({
  order: z.number().int().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  dramaticFunction: z.string().min(1),
  status: statusSchema,
  sourceIds: z.array(z.string()),
});
const episodeBriefSchema = z.object({
  order: z.number().int().min(1),
  title: z.string().min(1),
  dramaticFunction: z.string().min(1),
  coreEvent: z.string().min(1),
  hook: z.string().min(1),
  cliffhanger: z.string().min(1),
  status: statusSchema,
  sourceIds: z.array(z.string()),
});

export const architectOutputSchema = z.object({
  nodes: z.array(nodeSchema).min(1),
  episodeBriefs: z.array(episodeBriefSchema).min(1),
  unresolved: z.array(z.string()),
});

export type ArchitectOutput = z.infer<typeof architectOutputSchema>;

export const architectVersions = {
  agent: "StoryArchitectAgent@2026-07-24",
  prompt: "architect@v1",
  schema: "architect-output@v1",
} as const;

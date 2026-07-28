import { z } from "zod";

const writerSceneSchema = z.object({
  order: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  location: z.string().trim().min(1).max(160),
  time: z.string().trim().min(1).max(80),
  durationSecEst: z.number().int().min(1).max(300),
  characters: z.array(z.string().trim().min(1).max(120)).max(12),
  visualDescription: z.string().trim().min(1).max(20_000),
  actions: z.array(z.string().trim().min(1).max(2_000)).max(30),
  dialogues: z.array(z.object({
    speaker: z.string().trim().min(1).max(120),
    line: z.string().trim().min(1).max(2_000),
  })).max(50),
  narration: z.string().max(10_000).optional(),
  emotionalGoal: z.string().trim().min(1).max(5_000),
});

export const writerOutputSchema = z.object({
  scenes: z.array(writerSceneSchema).min(1).max(20),
  metrics: z.object({
    totalDurationSecEst: z.number().int().positive(),
    dialogueDurationSecEst: z.number().int().min(0),
    suggestedShotCount: z.number().int().min(1).max(30),
  }),
  warnings: z.array(z.string().min(1).max(2_000)).max(30),
}).superRefine((output, context) => {
  const hasContinuousOrders = output.scenes.every(
    (scene, index) => scene.order === index + 1,
  );
  if (!hasContinuousOrders) {
    context.addIssue({
      code: "custom",
      path: ["scenes"],
      message: "场景顺序必须从 1 连续递增",
    });
  }

  const duration = output.scenes.reduce(
    (total, scene) => total + scene.durationSecEst,
    0,
  );
  if (duration !== output.metrics.totalDurationSecEst) {
    context.addIssue({
      code: "custom",
      path: ["metrics", "totalDurationSecEst"],
      message: "总时长必须等于场景时长之和",
    });
  }
});

export type WriterOutput = z.infer<typeof writerOutputSchema>;

export const writerVersions = {
  agent: "WriterAgent@2026-07-28",
  prompt: "writer@v1",
  schema: "writer-output@v1",
} as const;

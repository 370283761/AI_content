import { z } from "zod";

export const scriptGenerateRequestSchema = z.object({});

export const scriptConfirmSchema = z.object({ confirmed: z.literal(true) });

export const sceneLockSchema = z.object({ locked: z.boolean() });

export type ScriptGenerateRequest = z.infer<typeof scriptGenerateRequestSchema>;
export type ScriptConfirmRequest = z.infer<typeof scriptConfirmSchema>;
export type SceneLockRequest = z.infer<typeof sceneLockSchema>;

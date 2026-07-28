import { z } from "zod";

import { taskKinds } from "@/src/ai/types";

const baseUrlSchema = z.string().url().superRefine((value, context) => {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "mock.local"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) {
    context.addIssue({ code: "custom", message: "远程模型地址必须使用 HTTPS" });
  }
});

export const providerKeySchema = z.string().trim().regex(/^[a-z][a-z0-9_-]{1,39}$/, "供应商标识仅支持小写字母、数字、下划线和连字符");

export const providerSettingSchema = z.object({
  displayName: z.string().trim().min(1).max(100),
  type: z.enum(["mock", "anthropic", "openai"]),
  baseUrl: baseUrlSchema,
  defaultModel: z.string().trim().min(1).max(120),
  enabled: z.boolean(),
  apiKey: z.string().trim().min(8).max(500).optional(),
  clearApiKey: z.boolean().default(false),
});

export const routeTaskSchema = z.enum(taskKinds);

export const routeSettingSchema = z.object({
  providerKey: providerKeySchema,
  model: z.string().trim().min(1).max(120),
});

export const connectionTestSchema = z.object({});

export type ProviderSettingInput = z.infer<typeof providerSettingSchema>;
export type RouteSettingInput = z.infer<typeof routeSettingSchema>;

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { z } from "zod";

import { taskKinds } from "@/src/ai/types";
import { env } from "@/src/shared/config/env";

const providerSchema = z.object({
  type: z.enum(["mock", "anthropic", "openai"]),
  base_url: z.string().url(),
  api_key_env: z.string().min(1).optional(),
  models: z.object({ default: z.string().min(1) }).catchall(z.string().min(1)),
});

export const aiProviderConfigSchema = z.object({
  providers: z.record(providerSchema),
  task_routing: z.record(z.enum(taskKinds), z.string().min(1)),
}).superRefine((config, context) => {
  for (const [task, provider] of Object.entries(config.task_routing)) {
    if (!config.providers[provider]) {
      context.addIssue({ code: "custom", path: ["task_routing", task], message: `未知供应商: ${provider}` });
    }
  }
});

export type AIProviderConfig = z.infer<typeof aiProviderConfigSchema>;
let cached: AIProviderConfig | undefined;

export async function loadAIProviderConfig(force = false) {
  if (cached && !force) return cached;
  const path = resolve(process.cwd(), env.AI_PROVIDER_CONFIG_PATH);
  cached = aiProviderConfigSchema.parse(JSON.parse(await readFile(path, "utf8")));
  return cached;
}

export function resolveProviderApiKey(config: AIProviderConfig["providers"][string]) {
  if (!config.api_key_env) return undefined;
  const apiKey = process.env[config.api_key_env];
  if (!apiKey) throw new Error(`缺少供应商密钥环境变量: ${config.api_key_env}`);
  return apiKey;
}

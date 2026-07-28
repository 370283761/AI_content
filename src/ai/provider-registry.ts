import { AnthropicProvider } from "@/src/ai/providers/anthropic-provider";
import { MockProvider } from "@/src/ai/providers/mock-provider";
import { OpenAICompatibleProvider } from "@/src/ai/providers/openai-provider";
import type { AIExecutionConfig } from "@/src/ai/execution-config";
import type { AIProvider } from "@/src/ai/types";

const overrides = new Map<string, AIProvider>();

export function registerAIProvider(provider: AIProvider) {
  overrides.set(provider.name, provider);
}

export function clearAIProviderOverrides() {
  overrides.clear();
}

export async function resolveAIProvider(config: AIExecutionConfig) {
  const override = overrides.get(config.providerKey);
  if (override) return override;

  if (config.type === "mock") return new MockProvider();
  if (!config.apiKey) throw new Error(`AI provider requires API key: ${config.providerKey}`);
  if (config.type === "anthropic") return new AnthropicProvider(config.providerKey, config.baseUrl, config.apiKey);
  return new OpenAICompatibleProvider(config.providerKey, config.baseUrl, config.apiKey);
}

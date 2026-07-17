import { AnthropicProvider } from "@/src/ai/providers/anthropic-provider";
import { MockProvider } from "@/src/ai/providers/mock-provider";
import { OpenAICompatibleProvider } from "@/src/ai/providers/openai-provider";
import { loadAIProviderConfig, resolveProviderApiKey } from "@/src/ai/config";
import type { AIProvider } from "@/src/ai/types";

const overrides = new Map<string, AIProvider>();

export function registerAIProvider(provider: AIProvider) {
  overrides.set(provider.name, provider);
}

export function clearAIProviderOverrides() {
  overrides.clear();
}

export async function resolveAIProvider(name: string) {
  const override = overrides.get(name);
  if (override) return override;

  const config = await loadAIProviderConfig();
  const provider = config.providers[name];
  if (!provider) throw new Error(`AI provider not configured: ${name}`);
  if (provider.type === "mock") return new MockProvider();
  const apiKey = resolveProviderApiKey(provider);
  if (!apiKey) throw new Error(`AI provider requires API key: ${name}`);
  if (provider.type === "anthropic") return new AnthropicProvider(name, provider.base_url, apiKey);
  return new OpenAICompatibleProvider(name, provider.base_url, apiKey);
}

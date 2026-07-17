import type { AIProvider, ProviderRequest, ProviderResponse } from "@/src/ai/types";

export class AnthropicProvider implements AIProvider {
  readonly name: string;

  constructor(
    name: string,
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {
    this.name = name;
  }

  async invoke(request: ProviderRequest, signal: AbortSignal): Promise<ProviderResponse> {
    const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/v1/messages`, {
      method: "POST",
      signal,
      headers: { "x-api-key": this.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.maxTokens ?? 4096,
        temperature: request.temperature,
        system: `${request.system}\n仅返回符合此 JSON Schema 的 JSON：${JSON.stringify(request.jsonSchema)}`,
        messages: [{ role: "user", content: JSON.stringify(request.repair ? { input: request.input, repair: request.repair } : request.input) }],
      }),
    });
    const body = await response.json() as {
      content?: Array<{ type: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
      model?: string;
      error?: { message?: string };
    };
    if (!response.ok) throw new Error(body.error?.message ?? `Anthropic request failed: ${response.status}`);
    const content = body.content?.find((item) => item.type === "text")?.text;
    if (!content) throw new Error("Anthropic provider returned empty content");
    return {
      content,
      model: body.model ?? request.model,
      usage: { promptTokens: body.usage?.input_tokens ?? 0, outputTokens: body.usage?.output_tokens ?? 0, costCents: 0 },
    };
  }
}

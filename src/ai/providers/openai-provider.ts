import type { AIProvider, ProviderRequest, ProviderResponse } from "@/src/ai/types";

export class OpenAICompatibleProvider implements AIProvider {
  readonly name: string;

  constructor(
    name: string,
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {
    this.name = name;
  }

  async invoke(request: ProviderRequest, signal: AbortSignal): Promise<ProviderResponse> {
    const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal,
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: request.model,
        temperature: request.temperature,
        max_tokens: request.maxTokens,
        response_format: { type: "json_schema", json_schema: { name: request.task, schema: request.jsonSchema, strict: true } },
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: JSON.stringify(request.repair ? { input: request.input, repair: request.repair } : request.input) },
        ],
      }),
    });
    const body = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
      model?: string;
      error?: { message?: string };
    };
    if (!response.ok) throw new Error(body.error?.message ?? `OpenAI compatible request failed: ${response.status}`);
    const content = body.choices?.[0]?.message?.content;
    if (!content) throw new Error("OpenAI compatible provider returned empty content");
    return {
      content,
      model: body.model ?? request.model,
      usage: { promptTokens: body.usage?.prompt_tokens ?? 0, outputTokens: body.usage?.completion_tokens ?? 0, costCents: 0 },
    };
  }
}

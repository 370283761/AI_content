import type { AIProvider, ProviderRequest, ProviderResponse } from "@/src/ai/types";

export type MockResponder = (request: ProviderRequest) => string | Promise<string>;

export class MockProvider implements AIProvider {
  readonly name = "mock";

  constructor(private readonly responder: MockResponder = (request) => JSON.stringify(request.input)) {}

  async invoke(request: ProviderRequest, signal: AbortSignal): Promise<ProviderResponse> {
    if (signal.aborted) throw signal.reason;
    const content = await this.responder(request);
    if (signal.aborted) throw signal.reason;
    return {
      content,
      model: request.model,
      usage: { promptTokens: 0, outputTokens: 0, costCents: 0 },
    };
  }
}

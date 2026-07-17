export const taskKinds = [
  "novel_generation",
  "story_analysis",
  "story_decisions",
  "story_architecture",
  "planning",
  "script_generation",
  "shot_split",
  "prompt_generation",
  "prompt_optimize",
] as const;

export type TaskKind = (typeof taskKinds)[number];

export type ProviderUsage = {
  promptTokens: number;
  outputTokens: number;
  costCents: number;
};

export type ProviderRequest = {
  task: TaskKind;
  model: string;
  system: string;
  input: Record<string, unknown>;
  jsonSchema: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
  repair?: {
    attempt: number;
    rawOutput: string;
    issues: Array<{ path: string; message: string }>;
  };
};

export type ProviderResponse = {
  content: string;
  usage: ProviderUsage;
  model?: string;
};

export interface AIProvider {
  readonly name: string;
  invoke(request: ProviderRequest, signal: AbortSignal): Promise<ProviderResponse>;
}

import { createHash, randomUUID } from "node:crypto";

import { AITaskStatus, Prisma } from "@prisma/client";
import type { ZodType } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

import { loadAIProviderConfig } from "@/src/ai/config";
import { resolveAIProvider } from "@/src/ai/provider-registry";
import type { ProviderResponse, ProviderUsage, TaskKind } from "@/src/ai/types";
import { getProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";
import { logEvent } from "@/src/shared/logger";

export type GatewayRequest<T> = {
  projectId: string;
  task: TaskKind;
  schema: ZodType<T>;
  system: string;
  input: Record<string, unknown>;
  contextRefs?: Array<{ type: string; id: string; version?: string }>;
  hints?: { maxTokens?: number; temperature?: number; timeoutMs?: number };
  provider?: string;
  traceId?: string;
  versions?: { agent: string; prompt: string; schema: string };
};

export type GatewayResult<T> = {
  data: T;
  usage: ProviderUsage;
  provider: string;
  model: string;
  taskId: string;
  traceId: string;
};

export class AIGatewayError extends Error {
  constructor(
    message: string,
    public readonly taskId: string,
    public readonly traceId: string,
    public readonly cause?: unknown,
  ) {
    super(message);
  }
}

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function parseJson(raw: string) {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenced?.[1] ?? trimmed) as unknown;
}

function parseAndValidate<T>(schema: ZodType<T>, raw: string) {
  try {
    const parsed = schema.safeParse(parseJson(raw));
    if (parsed.success) return parsed;
    return {
      success: false as const,
      issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    };
  } catch (error) {
    return {
      success: false as const,
      issues: [{ path: "$", message: error instanceof Error ? error.message : "无效 JSON" }],
    };
  }
}

async function invokeWithTimeout<T>(run: (signal: AbortSignal) => Promise<T>, timeoutMs: number) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`AI provider timeout after ${timeoutMs}ms`);
          controller.abort(error);
          reject(error);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function addUsage(total: ProviderUsage, usage: ProviderUsage) {
  total.promptTokens += usage.promptTokens;
  total.outputTokens += usage.outputTokens;
  total.costCents += usage.costCents;
}

export async function invokeAI<T>(request: GatewayRequest<T>): Promise<GatewayResult<T>> {
  await getProject(request.projectId);
  const config = await loadAIProviderConfig();
  const providerName = request.provider ?? config.task_routing[request.task];
  if (!providerName) throw new Error(`AI task routing not configured: ${request.task}`);
  const providerConfig = config.providers[providerName];
  if (!providerConfig) throw new Error(`AI provider not configured: ${providerName}`);
  const model = providerConfig.models.default;
  const traceId = request.traceId ?? randomUUID();
  const startedAt = new Date();
  const inputHash = hash(request.input);
  const task = await prisma.aITask.create({
    data: {
      projectId: request.projectId,
      traceId,
      kind: request.task,
      provider: providerName,
      model,
      agentVersion: request.versions?.agent ?? "unversioned",
      promptVersion: request.versions?.prompt ?? "unversioned",
      schemaVersion: request.versions?.schema ?? "unversioned",
      renderedPrompt: request.system,
      inputRef: { input: request.input, contextRefs: request.contextRefs ?? [], inputHash } as Prisma.InputJsonValue,
    },
  });
  const totalUsage: ProviderUsage = { promptTokens: 0, outputTokens: 0, costCents: 0 };
  let rawOutput = "";
  let retryCount = 0;
  let lastError: unknown;

  try {
    await prisma.aITask.update({ where: { id: task.id }, data: { status: AITaskStatus.running, startedAt } });
    const provider = await resolveAIProvider(providerName);
    const jsonSchema = zodToJsonSchema(request.schema, { target: "jsonSchema7", $refStrategy: "none" }) as Record<string, unknown>;
    let repair: { attempt: number; rawOutput: string; issues: Array<{ path: string; message: string }> } | undefined;

    for (let attempt = 0; attempt <= 2; attempt += 1) {
      retryCount = attempt;
      const timeoutMs = request.hints?.timeoutMs ?? 120_000;
      const attemptStartedAt = Date.now();
      let response: ProviderResponse;
      try {
        response = await invokeWithTimeout((signal) => provider.invoke({
            task: request.task,
            model,
            system: request.system,
            input: request.input,
            jsonSchema,
            maxTokens: request.hints?.maxTokens,
            temperature: request.hints?.temperature,
            repair,
          }, signal), timeoutMs);
      } catch (error) {
        lastError = error;
        await prisma.aITaskAttempt.create({
          data: {
            taskId: task.id,
            attemptNo: attempt + 1,
            kind: attempt === 0 ? "initial" : "repair",
            status: "failed",
            durationMs: Date.now() - attemptStartedAt,
            error: error instanceof Error ? error.message : "Unknown provider error",
          },
        });
        if (attempt === 2) throw error;
        continue;
      }

      rawOutput = response.content;
      addUsage(totalUsage, response.usage);
      const parsed = parseAndValidate(request.schema, rawOutput);
      if (parsed.success) {
        await prisma.aITaskAttempt.create({
          data: {
            taskId: task.id,
            attemptNo: attempt + 1,
            kind: attempt === 0 ? "initial" : "repair",
            status: "success",
            rawOutput,
            promptTokens: response.usage.promptTokens,
            outputTokens: response.usage.outputTokens,
            costCents: response.usage.costCents,
            durationMs: Date.now() - attemptStartedAt,
          },
        });
        const finishedAt = new Date();
        const durationMs = finishedAt.getTime() - startedAt.getTime();
        const outputHash = hash(parsed.data);
        await prisma.aITask.update({
          where: { id: task.id },
          data: {
            status: AITaskStatus.success,
            model: response.model ?? model,
            outputRef: { data: parsed.data, outputHash } as Prisma.InputJsonValue,
            rawOutput,
            promptTokens: totalUsage.promptTokens,
            outputTokens: totalUsage.outputTokens,
            costCents: totalUsage.costCents,
            retryCount,
            durationMs,
            finishedAt,
          },
        });
        logEvent("info", "ai_task_completed", {
          traceId,
          taskId: task.id,
          agent: request.task,
          provider: providerName,
          model: response.model ?? model,
          inputHash,
          outputHash,
          durationMs,
          cost: totalUsage.costCents,
          schemaOk: true,
          retryCount,
        });
        return { data: parsed.data, usage: totalUsage, provider: providerName, model: response.model ?? model, taskId: task.id, traceId };
      }
      repair = {
        attempt: attempt + 1,
        rawOutput,
        issues: parsed.issues,
      };
      await prisma.aITaskAttempt.create({
        data: {
          taskId: task.id,
          attemptNo: attempt + 1,
          kind: attempt === 0 ? "initial" : "repair",
          status: "invalid",
          rawOutput,
          validationIssues: parsed.issues as Prisma.InputJsonValue,
          promptTokens: response.usage.promptTokens,
          outputTokens: response.usage.outputTokens,
          costCents: response.usage.costCents,
          durationMs: Date.now() - attemptStartedAt,
        },
      });
      lastError = new Error(`AI output validation failed: ${parsed.issues.map((issue) => `${issue.path} ${issue.message}`).join("; ")}`);
    }
    throw lastError ?? new Error("AI output failed schema validation after 2 repair attempts");
  } catch (error) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    const message = error instanceof Error ? error.message : "Unknown AI gateway error";
    await prisma.aITask.update({
      where: { id: task.id },
      data: {
        status: AITaskStatus.failed,
        rawOutput: rawOutput || undefined,
        promptTokens: totalUsage.promptTokens,
        outputTokens: totalUsage.outputTokens,
        costCents: totalUsage.costCents,
        retryCount,
        error: message,
        durationMs,
        finishedAt,
      },
    });
    logEvent("error", "ai_task_failed", {
      traceId,
      taskId: task.id,
      agent: request.task,
      provider: providerName,
      model,
      inputHash,
      outputHash: rawOutput ? hash(rawOutput) : undefined,
      durationMs,
      cost: totalUsage.costCents,
      schemaOk: false,
      retryCount,
      error: message,
    });
    throw new AIGatewayError(message, task.id, traceId, error);
  }
}

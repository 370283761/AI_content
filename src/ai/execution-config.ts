import { loadAIProviderConfig } from "@/src/ai/config";
import type { TaskKind } from "@/src/ai/types";
import { decryptCredential } from "@/src/modules/ai-settings/credential-crypto";
import { getProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";
import { ApiError } from "@/src/shared/http/api-error";

export type AIExecutionConfig = {
  providerKey: string;
  type: "mock" | "anthropic" | "openai";
  baseUrl: string;
  model: string;
  apiKey?: string;
  source: "request" | "database" | "file";
};

export type AIExecutionOverride = { provider?: string; model?: string };

async function loadWorkspaceExecutionRecords(workspaceId: string) {
  const [file, providerSettings, modelRoutes] = await Promise.all([
    loadAIProviderConfig(),
    prisma.aiProviderSetting.findMany({ where: { workspaceId } }),
    prisma.aiModelRoute.findMany({ where: { workspaceId } }),
  ]);
  return { file, providerSettings, modelRoutes };
}

type WorkspaceExecutionRecords = Awaited<ReturnType<typeof loadWorkspaceExecutionRecords>>;

function resolveProviderConfig(
  records: WorkspaceExecutionRecords,
  providerKey: string,
  model: string | undefined,
  source: AIExecutionConfig["source"],
): AIExecutionConfig {
  const { file, providerSettings } = records;
  const databaseProvider = providerSettings.find((provider) => provider.key === providerKey);
  const fileProvider = file.providers[providerKey];
  if (!databaseProvider && !fileProvider) {
    throw new ApiError(400, "PROVIDER_NOT_FOUND", `模型供应商不存在: ${providerKey}`);
  }
  if (databaseProvider && !databaseProvider.enabled) {
    throw new ApiError(409, "PROVIDER_DISABLED", `模型供应商已停用: ${providerKey}`);
  }

  const type = (databaseProvider?.type ?? fileProvider?.type) as AIExecutionConfig["type"];
  const baseUrl = databaseProvider?.baseUrl ?? fileProvider?.base_url;
  const defaultModel = databaseProvider?.defaultModel ?? fileProvider?.models.default;
  if (!baseUrl || !defaultModel) {
    throw new ApiError(409, "PROVIDER_INCOMPLETE", `模型供应商配置不完整: ${providerKey}`);
  }

  let apiKey: string | undefined;
  if (databaseProvider?.apiKeyCiphertext) {
    try {
      apiKey = decryptCredential(databaseProvider.apiKeyCiphertext);
    } catch {
      throw new ApiError(409, "PROVIDER_CREDENTIAL_UNAVAILABLE", `无法解密模型供应商密钥: ${providerKey}`);
    }
  }
  if (!apiKey && fileProvider?.api_key_env) apiKey = process.env[fileProvider.api_key_env];
  if (type !== "mock" && !apiKey) {
    throw new ApiError(409, "PROVIDER_CREDENTIAL_MISSING", `模型供应商尚未配置 API Key: ${providerKey}`);
  }

  return { providerKey, type, baseUrl, model: model ?? defaultModel, apiKey, source };
}

export async function resolveWorkspaceAIProviderConfig(
  workspaceId: string,
  providerKey: string,
  model?: string,
  source: AIExecutionConfig["source"] = "request",
): Promise<AIExecutionConfig> {
  return resolveProviderConfig(await loadWorkspaceExecutionRecords(workspaceId), providerKey, model, source);
}

export async function resolveAIExecutionConfig(
  projectId: string,
  task: TaskKind,
  override: AIExecutionOverride = {},
): Promise<AIExecutionConfig> {
  const project = await getProject(projectId);
  const records = await loadWorkspaceExecutionRecords(project.workspaceId);
  const { file, modelRoutes } = records;
  const databaseRoute = modelRoutes.find((route) => route.taskKind === task);
  const fileProviderKey = file.task_routing[task];
  const routedProviderKey = databaseRoute?.providerKey ?? fileProviderKey;
  const providerKey = override.provider ?? routedProviderKey;

  if (!providerKey) throw new ApiError(409, "AI_ROUTE_NOT_CONFIGURED", `AI 任务尚未配置模型路由: ${task}`);

  const hasRequestOverride = override.provider !== undefined || override.model !== undefined;
  const routeModel = override.model ?? (override.provider ? undefined : databaseRoute?.model);
  return resolveProviderConfig(
    records,
    providerKey,
    routeModel,
    hasRequestOverride ? "request" : databaseRoute ? "database" : "file",
  );
}

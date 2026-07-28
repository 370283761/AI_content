import { loadAIProviderConfig } from "@/src/ai/config";
import { resolveWorkspaceAIProviderConfig } from "@/src/ai/execution-config";
import { resolveAIProvider } from "@/src/ai/provider-registry";
import { taskKinds, type TaskKind } from "@/src/ai/types";
import { encryptCredential, maskCredential } from "@/src/modules/ai-settings/credential-crypto";
import { providerKeySchema, providerSettingSchema, routeSettingSchema, routeTaskSchema } from "@/src/modules/ai-settings/schemas";
import { prisma } from "@/src/shared/db/prisma";
import { ApiError } from "@/src/shared/http/api-error";
import { getDefaultTenant } from "@/src/shared/tenant/default-tenant";

export type ProviderType = "mock" | "anthropic" | "openai";
export type CredentialSource = "database" | "environment" | "none";

export type PublicAIProvider = {
  key: string;
  displayName: string;
  type: ProviderType;
  baseUrl: string;
  defaultModel: string;
  enabled: boolean;
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  credentialSource: CredentialSource;
  source: "database" | "file";
};

export type PublicAIModelRoute = {
  providerKey: string;
  model: string;
  source: "database" | "file";
};

const displayNames: Record<string, string> = { mock: "Mock", claude: "Claude", gpt56: "GPT-5.6" };

async function workspaceRecords(workspaceId: string) {
  const [providerSettings, modelRoutes] = await Promise.all([
    prisma.aiProviderSetting.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
    prisma.aiModelRoute.findMany({ where: { workspaceId } }),
  ]);
  return { providerSettings, modelRoutes };
}

function credentialStatus(providerKey: string, database: Awaited<ReturnType<typeof workspaceRecords>>["providerSettings"][number] | undefined, file: Awaited<ReturnType<typeof loadAIProviderConfig>>) {
  if (database?.apiKeyCiphertext && database.apiKeyLast4) {
    return { hasApiKey: true, apiKeyMasked: `••••${database.apiKeyLast4}`, credentialSource: "database" as const };
  }
  const envName = file.providers[providerKey]?.api_key_env;
  const value = envName ? process.env[envName] : undefined;
  if (value) return { hasApiKey: true, apiKeyMasked: maskCredential(value), credentialSource: "environment" as const };
  return { hasApiKey: providerKey === "mock", apiKeyMasked: null, credentialSource: "none" as const };
}

async function mergedSettings(workspaceId: string) {
  const file = await loadAIProviderConfig();
  const { providerSettings, modelRoutes } = await workspaceRecords(workspaceId);
  const databaseByKey = new Map(providerSettings.map((provider) => [provider.key, provider]));
  const keys = [...new Set([...Object.keys(file.providers), ...providerSettings.map((provider) => provider.key)])];
  const providers = keys.map((key): PublicAIProvider => {
    const database = databaseByKey.get(key);
    const fallback = file.providers[key];
    if (!database && !fallback) throw new Error(`AI provider disappeared while resolving settings: ${key}`);
    return {
      key,
      displayName: database?.displayName ?? displayNames[key] ?? key,
      type: (database?.type ?? fallback!.type) as ProviderType,
      baseUrl: database?.baseUrl ?? fallback!.base_url,
      defaultModel: database?.defaultModel ?? fallback!.models.default,
      enabled: database?.enabled ?? true,
      ...credentialStatus(key, database, file),
      source: database ? "database" : "file",
    };
  });
  const providerByKey = new Map(providers.map((provider) => [provider.key, provider]));
  const databaseRouteByTask = new Map(modelRoutes.map((route) => [route.taskKind, route]));
  const routes = Object.fromEntries(taskKinds.map((task) => {
    const database = databaseRouteByTask.get(task);
    if (database) return [task, { providerKey: database.providerKey, model: database.model, source: "database" as const }];
    const providerKey = file.task_routing[task];
    if (!providerKey) throw new Error(`AI task route is not configured: ${task}`);
    const provider = providerByKey.get(providerKey);
    if (!provider) throw new Error(`AI task route references an unknown provider: ${task} -> ${providerKey}`);
    return [task, { providerKey, model: provider.defaultModel, source: "file" as const }];
  })) as Record<TaskKind, PublicAIModelRoute>;
  return { providers, routes, taskKinds: [...taskKinds] };
}

export async function getAISettings() {
  const { workspace } = await getDefaultTenant();
  return mergedSettings(workspace.id);
}

export async function upsertAIProviderSetting(keyInput: string, input: unknown) {
  const key = providerKeySchema.parse(keyInput);
  const data = providerSettingSchema.parse(input);
  const { workspace } = await getDefaultTenant();
  const current = await prisma.aiProviderSetting.findUnique({ where: { workspaceId_key: { workspaceId: workspace.id, key } } });
  let apiKeyCiphertext = current?.apiKeyCiphertext ?? null;
  let apiKeyLast4 = current?.apiKeyLast4 ?? null;
  if (data.clearApiKey) {
    apiKeyCiphertext = null;
    apiKeyLast4 = null;
  } else if (data.apiKey) {
    try {
      apiKeyCiphertext = encryptCredential(data.apiKey);
      apiKeyLast4 = data.apiKey.slice(-4);
    } catch (error) {
      throw new ApiError(409, "CREDENTIAL_ENCRYPTION_UNAVAILABLE", error instanceof Error ? error.message : "无法安全保存 API Key");
    }
  }
  await prisma.aiProviderSetting.upsert({
    where: { workspaceId_key: { workspaceId: workspace.id, key } },
    update: {
      displayName: data.displayName,
      type: data.type,
      baseUrl: data.baseUrl,
      defaultModel: data.defaultModel,
      enabled: data.enabled,
      apiKeyCiphertext,
      apiKeyLast4,
    },
    create: {
      workspaceId: workspace.id,
      key,
      displayName: data.displayName,
      type: data.type,
      baseUrl: data.baseUrl,
      defaultModel: data.defaultModel,
      enabled: data.enabled,
      apiKeyCiphertext,
      apiKeyLast4,
    },
  });
  return (await mergedSettings(workspace.id)).providers.find((provider) => provider.key === key)!;
}

export async function setAIModelRoute(taskInput: string, input: unknown) {
  const task = routeTaskSchema.parse(taskInput);
  const data = routeSettingSchema.parse(input);
  const { workspace } = await getDefaultTenant();
  const settings = await mergedSettings(workspace.id);
  const provider = settings.providers.find((item) => item.key === data.providerKey);
  if (!provider) throw new ApiError(400, "PROVIDER_NOT_FOUND", "选择的模型供应商不存在");
  if (!provider.enabled) throw new ApiError(409, "PROVIDER_DISABLED", "选择的模型供应商已停用");
  await prisma.aiModelRoute.upsert({
    where: { workspaceId_taskKind: { workspaceId: workspace.id, taskKind: task } },
    update: { providerKey: data.providerKey, model: data.model },
    create: { workspaceId: workspace.id, taskKind: task, providerKey: data.providerKey, model: data.model },
  });
  return { providerKey: data.providerKey, model: data.model, source: "database" as const };
}

export async function testAIProviderConnection(keyInput: string) {
  const key = providerKeySchema.parse(keyInput);
  const { workspace } = await getDefaultTenant();
  const execution = await resolveWorkspaceAIProviderConfig(workspace.id, key);
  const provider = await resolveAIProvider(execution);
  const startedAt = Date.now();

  try {
    await provider.invoke({
      task: "story_analysis",
      model: execution.model,
      system: "这是一次模型连接测试。请仅返回一个 JSON 对象。",
      input: { connectionTest: true },
      jsonSchema: { type: "object" },
      maxTokens: 32,
      temperature: 0,
    }, AbortSignal.timeout(15_000));
    return {
      ok: true,
      provider: execution.providerKey,
      model: execution.model,
      durationMs: Date.now() - startedAt,
      message: "连接成功",
    };
  } catch {
    return {
      ok: false,
      provider: execution.providerKey,
      model: execution.model,
      durationMs: Date.now() - startedAt,
      message: "连接失败，请检查 Base URL、API Key 和模型名称",
    };
  }
}

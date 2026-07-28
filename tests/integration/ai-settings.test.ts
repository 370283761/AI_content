import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveWorkspaceAIProviderConfig } from "@/src/ai/execution-config";
import { getAISettings, setAIModelRoute, upsertAIProviderSetting } from "@/src/modules/ai-settings/service";
import { prisma } from "@/src/shared/db/prisma";
import { getDefaultTenant } from "@/src/shared/tenant/default-tenant";
import { GET as getSettingsRoute } from "@/app/api/settings/ai-providers/route";
import { PUT as putProviderRoute } from "@/app/api/settings/ai-providers/[key]/route";
import { POST as testProviderRoute } from "@/app/api/settings/ai-providers/[key]/test/route";

const originalEncryptionKey = process.env.AI_CREDENTIALS_ENCRYPTION_KEY;

describe("workspace AI settings", () => {
  beforeAll(async () => {
    process.env.AI_CREDENTIALS_ENCRYPTION_KEY = "m3-integration-key-with-at-least-32-characters";
    const { workspace } = await getDefaultTenant();
    await prisma.aiModelRoute.deleteMany({ where: { workspaceId: workspace.id } });
    await prisma.aiProviderSetting.deleteMany({ where: { workspaceId: workspace.id } });
  });

  afterAll(async () => {
    const { workspace } = await getDefaultTenant();
    await prisma.aiModelRoute.deleteMany({ where: { workspaceId: workspace.id } });
    await prisma.aiProviderSetting.deleteMany({ where: { workspaceId: workspace.id } });
    if (originalEncryptionKey === undefined) delete process.env.AI_CREDENTIALS_ENCRYPTION_KEY;
    else process.env.AI_CREDENTIALS_ENCRYPTION_KEY = originalEncryptionKey;
    await prisma.$disconnect();
  });

  it("returns file fallback providers without exposing credentials", async () => {
    const settings = await getAISettings();
    expect(settings.providers.map((provider) => provider.key)).toEqual(expect.arrayContaining(["mock", "claude", "gpt56"]));
    expect(settings.routes.story_analysis).toMatchObject({ providerKey: "mock", source: "file" });
    expect(JSON.stringify(settings)).not.toMatch(/apiKeyCiphertext|CLAUDE_API_KEY/);
  });

  it("stores a credential encrypted and only returns its suffix", async () => {
    await upsertAIProviderSetting("claude", {
      displayName: "Claude",
      type: "anthropic",
      baseUrl: "https://api.anthropic.com",
      defaultModel: "claude-sonnet-4-5",
      enabled: true,
      apiKey: "sk-ant-secret-1234",
    });

    const settings = await getAISettings();
    expect(settings.providers.find((provider) => provider.key === "claude")).toMatchObject({
      hasApiKey: true,
      apiKeyMasked: "••••1234",
      credentialSource: "database",
      source: "database",
    });
    expect(JSON.stringify(settings)).not.toContain("sk-ant-secret-1234");

    const stored = await prisma.aiProviderSetting.findFirstOrThrow({ where: { key: "claude" } });
    expect(stored.apiKeyCiphertext).not.toContain("sk-ant-secret-1234");
  });

  it("persists a model route and restores it in the public settings", async () => {
    const route = await setAIModelRoute("story_analysis", { providerKey: "claude", model: "claude-sonnet-4-5" });
    expect(route).toEqual({ providerKey: "claude", model: "claude-sonnet-4-5", source: "database" });
    expect((await getAISettings()).routes.story_analysis).toEqual(route);
  });

  it("saves and restores a provider through the public API without exposing its key", async () => {
    const secret = "sk-api-contract-secret-5678";
    const putResponse = await putProviderRoute(new Request("http://localhost/api/settings/ai-providers/gpt56", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        displayName: "GPT-5.6",
        type: "openai",
        baseUrl: "https://api.openai.com/v1",
        defaultModel: "gpt-5.6-mini",
        enabled: true,
        apiKey: secret,
      }),
    }), { params: Promise.resolve({ key: "gpt56" }) });
    expect(putResponse.status).toBe(200);
    expect(JSON.stringify(await putResponse.json())).not.toContain(secret);

    const getResponse = await getSettingsRoute();
    const body = await getResponse.json();
    expect(getResponse.status).toBe(200);
    expect(body.providers.find((provider: { key: string }) => provider.key === "gpt56")).toMatchObject({
      apiKeyMasked: "••••5678",
      credentialSource: "database",
    });
    expect(JSON.stringify(body)).not.toContain(secret);
  });

  it("tests a configured provider connection through the public API", async () => {
    await upsertAIProviderSetting("connection-mock", {
      displayName: "Connection Mock",
      type: "mock",
      baseUrl: "http://mock.local",
      defaultModel: "connection-test-v1",
      enabled: true,
    });

    const response = await testProviderRoute(new Request("http://localhost/api/settings/ai-providers/connection-mock/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }), { params: Promise.resolve({ key: "connection-mock" }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, provider: "connection-mock", model: "connection-test-v1" });
    expect(body.durationMs).toBeTypeOf("number");
    expect(body.message).toBe("连接成功");
  });

  it("rejects disabled providers and real providers without credentials", async () => {
    const { workspace } = await getDefaultTenant();
    await upsertAIProviderSetting("disabled-mock", {
      displayName: "Disabled Mock",
      type: "mock",
      baseUrl: "http://mock.local",
      defaultModel: "mock-disabled",
      enabled: false,
    });
    await upsertAIProviderSetting("missing-key", {
      displayName: "Missing Key",
      type: "openai",
      baseUrl: "https://models.example.com/v1",
      defaultModel: "example-model",
      enabled: true,
    });

    await expect(resolveWorkspaceAIProviderConfig(workspace.id, "disabled-mock")).rejects.toMatchObject({ code: "PROVIDER_DISABLED" });
    await expect(resolveWorkspaceAIProviderConfig(workspace.id, "missing-key")).rejects.toMatchObject({ code: "PROVIDER_CREDENTIAL_MISSING" });
  });
});

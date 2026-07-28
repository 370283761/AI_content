# AI Provider and Model Settings Implementation Plan

> **实施状态（2026-07-28）**：M3.0 已完成。数据模型、加密密钥、设置 API、动态 Gateway 路由、`/settings/ai`、运行状态标识和显式真实模型冒烟门禁均已落地。质量门禁：单元 27/27、集成 27/27、E2E 4/4、生产构建通过；真实模型调用因未提供真实凭证保持显式跳过。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在系统内提供安全、可验证的大模型供应商、调用模型和 Agent 任务路由配置，并让创作者明确知道当前使用的是 Mock 还是真实模型。

**Architecture:** 新增工作空间级 `AIProviderSetting` 与 `AIModelRoute`，数据库配置覆盖 `config/ai-providers.json`，配置文件继续作为首次启动和故障回退。API Key 只在服务端使用 AES-256-GCM 加密保存，任何查询、日志和前端响应都不得返回明文；AI Gateway 在每次任务开始时解析实际 provider/model，并将结果写入 `AITask`。

**Tech Stack:** Next.js 15 App Router、TypeScript、React 19、Prisma 6、PostgreSQL、Zod、Vitest、Playwright、Node.js `crypto`、现有 AI Gateway。

## Global Constraints

- 设置范围是当前默认 Workspace，不增加登录、角色或复杂权限体系。
- `mock`、`anthropic`、`openai` 是 M3 支持的 Provider 类型；OpenAI 兼容供应商允许自定义 Base URL。
- API Key 不得出现在客户端响应、React Server Component Props、日志、AITask 输入快照或错误详情中。
- UI 保存 API Key 必须依赖 `AI_CREDENTIALS_ENCRYPTION_KEY`；没有主密钥时允许读取环境变量密钥，但拒绝把新密钥写入数据库。
- `config/ai-providers.json` 是只读回退配置，设置页面不得修改仓库文件。
- 每个 `TaskKind` 可分别选择 Provider 和 Model；未设置数据库路由时使用配置文件路由。
- `mock` 必须始终可用，测试不得访问真实网络或真实模型。
- Base URL 默认要求 HTTPS；仅 `localhost`、`127.0.0.1` 和 `mock.local` 允许 HTTP。
- 普通创作者页面只展示 Provider/Model/Mock 状态，不展示 API Key、Base URL、Token 技术细节。
- 所有变更遵守 TDD、`lockGuard`、结构化输出和 AITask 可追踪约定。

---

## File Map

**Create:**

- `src/modules/ai-settings/credential-crypto.ts`：API Key 加密、解密与脱敏。
- `src/modules/ai-settings/schemas.ts`：Provider、路由和连接测试请求 Schema。
- `src/modules/ai-settings/service.ts`：工作空间级设置读写和安全 DTO。
- `src/ai/execution-config.ts`：合并数据库设置与文件回退，解析实际执行配置。
- `app/api/settings/ai-providers/route.ts`：设置总览。
- `app/api/settings/ai-providers/[key]/route.ts`：单供应商保存。
- `app/api/settings/ai-providers/[key]/test/route.ts`：连接测试。
- `app/api/settings/ai-routes/[task]/route.ts`：Agent 任务路由保存。
- `app/settings/ai/page.tsx`：模型设置页面。
- `src/components/ai-settings-console.tsx`：供应商卡片和任务路由表。
- `src/components/ai-provider-badge.tsx`：创作者页面 Mock/真实模型标识。
- `tests/unit/ai-settings/credential-crypto.test.ts`：加密与脱敏测试。
- `tests/unit/ai-settings/schemas.test.ts`：设置输入测试。
- `tests/integration/ai-settings.test.ts`：持久化、回退、路由与密钥不泄露测试。
- `tests/e2e/ai-settings.spec.ts`：设置页和模型标识 E2E。
- `tests/smoke/real-ai-provider.test.ts`：显式开启的真实模型冒烟测试。
- `prisma/migrations/20260728160000_m3_ai_provider_settings/migration.sql`：设置表迁移。

**Modify:**

- `prisma/schema.prisma`：增加工作空间级 Provider 与任务路由模型。
- `src/shared/config/env.ts`、`.env.example`：增加加密主密钥。
- `src/ai/gateway.ts`：使用动态执行配置并记录实际模型。
- `src/ai/provider-registry.ts`：接受已解析的 Provider 参数。
- `src/components/project-shell.tsx`：增加“模型设置”入口。
- `src/components/co-creation-canvas.tsx`：显示当前 AI 类型。
- `src/components/planning-editor.tsx`：显示当前 AI 类型。
- `docs/MVP_REQUIREMENTS.md`、`docs/TECHNICAL_DESIGN.md`、`docs/DEVELOPMENT_PLAN.md`、`功能清单.md`、`测试用例.md`、`项目结构.md`：同步需求、接口、计划和验收。

---

### Task 1: Provider Settings Data and Credential Security

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260727120000_m3_ai_provider_settings/migration.sql`
- Modify: `src/shared/config/env.ts`
- Modify: `.env.example`
- Create: `src/modules/ai-settings/credential-crypto.ts`
- Test: `tests/unit/ai-settings/credential-crypto.test.ts`

**Interfaces:**

- Produces: `encryptCredential(value: string): string`
- Produces: `decryptCredential(payload: string): string`
- Produces: `maskCredential(value: string): string`
- Produces: Prisma models `AIProviderSetting` and `AIModelRoute`

- [ ] **Step 1: Write the failing credential tests**

```ts
import { beforeEach, describe, expect, it } from "vitest";

describe("AI credential crypto", () => {
  beforeEach(() => {
    process.env.AI_CREDENTIALS_ENCRYPTION_KEY = "m3-test-key-with-at-least-32-characters";
  });

  it("round-trips without storing plaintext", async () => {
    const { decryptCredential, encryptCredential } = await import("@/src/modules/ai-settings/credential-crypto");
    const encrypted = encryptCredential("sk-secret-1234");
    expect(encrypted).not.toContain("sk-secret-1234");
    expect(decryptCredential(encrypted)).toBe("sk-secret-1234");
  });

  it("only exposes the last four characters", async () => {
    const { maskCredential } = await import("@/src/modules/ai-settings/credential-crypto");
    expect(maskCredential("sk-secret-1234")).toBe("••••1234");
  });
});
```

- [ ] **Step 2: Run the credential tests and verify failure**

Run: `pnpm vitest run tests/unit/ai-settings/credential-crypto.test.ts`

Expected: FAIL because `credential-crypto.ts` does not exist.

- [ ] **Step 3: Add the encryption environment variable**

Add to `src/shared/config/env.ts`:

```ts
AI_CREDENTIALS_ENCRYPTION_KEY: z.string().min(32).optional(),
```

Add to `.env.example`:

```dotenv
AI_CREDENTIALS_ENCRYPTION_KEY=
```

- [ ] **Step 4: Add workspace-scoped Prisma models**

Add relations to `Workspace`:

```prisma
aiProviderSettings AIProviderSetting[]
aiModelRoutes      AIModelRoute[]
```

Add models:

```prisma
model AIProviderSetting {
  id                   String    @id @default(uuid()) @db.Uuid
  workspaceId          String    @map("workspace_id") @db.Uuid
  key                  String    @db.VarChar(40)
  displayName          String    @map("display_name") @db.VarChar(100)
  type                 String    @db.VarChar(20)
  baseUrl              String    @map("base_url") @db.VarChar(500)
  defaultModel         String    @map("default_model") @db.VarChar(120)
  apiKeyCiphertext     String?   @map("api_key_ciphertext") @db.Text
  apiKeyLast4          String?   @map("api_key_last4") @db.VarChar(8)
  enabled              Boolean   @default(true)
  workspace            Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  createdAt            DateTime  @default(now()) @map("created_at")
  updatedAt            DateTime  @updatedAt @map("updated_at")

  @@unique([workspaceId, key])
  @@map("ai_provider_settings")
}

model AIModelRoute {
  id          String    @id @default(uuid()) @db.Uuid
  workspaceId String    @map("workspace_id") @db.Uuid
  taskKind    String    @map("task_kind") @db.VarChar(50)
  providerKey String    @map("provider_key") @db.VarChar(40)
  model       String    @db.VarChar(120)
  workspace   Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")

  @@unique([workspaceId, taskKind])
  @@index([workspaceId, providerKey])
  @@map("ai_model_routes")
}
```

- [ ] **Step 5: Implement AES-256-GCM credential helpers**

Create `src/modules/ai-settings/credential-crypto.ts`:

```ts
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

import { env } from "@/src/shared/config/env";

function encryptionKey() {
  if (!env.AI_CREDENTIALS_ENCRYPTION_KEY) throw new Error("AI_CREDENTIALS_ENCRYPTION_KEY is required to save API keys");
  return createHash("sha256").update(env.AI_CREDENTIALS_ENCRYPTION_KEY).digest();
}

export function encryptCredential(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), ciphertext.toString("base64")].join(".");
}

export function decryptCredential(payload: string) {
  const [iv, tag, ciphertext] = payload.split(".");
  if (!iv || !tag || !ciphertext) throw new Error("Invalid encrypted credential payload");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]).toString("utf8");
}

export function maskCredential(value: string) {
  return `••••${value.slice(-4)}`;
}
```

- [ ] **Step 6: Generate migration and pass tests**

Run: `pnpm prisma migrate dev --name m3_ai_provider_settings`

Expected: migration creates `ai_provider_settings` and `ai_model_routes`.

Run: `pnpm vitest run tests/unit/ai-settings/credential-crypto.test.ts`

Expected: 2 tests pass.

- [ ] **Step 7: Commit the security foundation**

```bash
git add prisma src/shared/config/env.ts .env.example src/modules/ai-settings/credential-crypto.ts tests/unit/ai-settings/credential-crypto.test.ts
git commit -m "feat(ai-settings): add secure provider configuration storage"
```

---

### Task 2: Settings Schemas, Service, and APIs

**Files:**

- Create: `src/modules/ai-settings/schemas.ts`
- Create: `src/modules/ai-settings/service.ts`
- Create: `app/api/settings/ai-providers/route.ts`
- Create: `app/api/settings/ai-providers/[key]/route.ts`
- Create: `app/api/settings/ai-providers/[key]/test/route.ts`
- Create: `app/api/settings/ai-routes/[task]/route.ts`
- Test: `tests/unit/ai-settings/schemas.test.ts`
- Test: `tests/integration/ai-settings.test.ts`

**Interfaces:**

- Consumes: `encryptCredential`, `decryptCredential`, `maskCredential`
- Produces: `getAISettings()` returning redacted providers and routes
- Produces: `upsertAIProviderSetting(key: string, input: unknown)`
- Produces: `setAIModelRoute(task: string, input: unknown)`
- Produces: `testAIProviderConnection(key: string)`

- [ ] **Step 1: Write failing Schema tests**

```ts
import { describe, expect, it } from "vitest";
import { providerSettingSchema, routeSettingSchema } from "@/src/modules/ai-settings/schemas";

describe("AI settings schemas", () => {
  it("accepts an OpenAI-compatible provider and task route", () => {
    expect(providerSettingSchema.parse({ displayName: "OpenAI", type: "openai", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-5", enabled: true })).toBeTruthy();
    expect(routeSettingSchema.parse({ providerKey: "openai", model: "gpt-5" })).toBeTruthy();
  });

  it("rejects insecure remote URLs", () => {
    expect(() => providerSettingSchema.parse({ displayName: "Bad", type: "openai", baseUrl: "http://remote.example.com", defaultModel: "model", enabled: true })).toThrow();
  });
});
```

- [ ] **Step 2: Implement strict request Schemas**

Create `src/modules/ai-settings/schemas.ts` with:

```ts
import { z } from "zod";
import { taskKinds } from "@/src/ai/types";

const baseUrlSchema = z.string().url().superRefine((value, context) => {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "mock.local"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) context.addIssue({ code: "custom", message: "远程模型地址必须使用 HTTPS" });
});

export const providerSettingSchema = z.object({
  displayName: z.string().trim().min(1).max(100),
  type: z.enum(["mock", "anthropic", "openai"]),
  baseUrl: baseUrlSchema,
  defaultModel: z.string().trim().min(1).max(120),
  enabled: z.boolean(),
  apiKey: z.string().trim().min(8).max(500).optional(),
  clearApiKey: z.boolean().default(false),
});

export const routeTaskSchema = z.enum(taskKinds);
export const routeSettingSchema = z.object({ providerKey: z.string().trim().min(1).max(40), model: z.string().trim().min(1).max(120) });
```

- [ ] **Step 3: Write integration tests for redaction and route persistence**

```ts
it("stores encrypted keys and never returns plaintext", async () => {
  await upsertAIProviderSetting("claude", { displayName: "Claude", type: "anthropic", baseUrl: "https://api.anthropic.com", defaultModel: "claude-sonnet-4-5", enabled: true, apiKey: "sk-ant-secret-1234" });
  const settings = await getAISettings();
  expect(JSON.stringify(settings)).not.toContain("sk-ant-secret-1234");
  expect(settings.providers.find((item) => item.key === "claude")).toMatchObject({ hasApiKey: true, apiKeyMasked: "••••1234" });
});

it("persists a model per task", async () => {
  await setAIModelRoute("story_analysis", { providerKey: "claude", model: "claude-sonnet-4-5" });
  expect((await getAISettings()).routes.story_analysis).toEqual({ providerKey: "claude", model: "claude-sonnet-4-5", source: "database" });
});
```

- [ ] **Step 4: Implement service redaction and file fallback merge**

`getAISettings()` must return this public shape and no other Provider fields:

```ts
type PublicAIProvider = {
  key: string;
  displayName: string;
  type: "mock" | "anthropic" | "openai";
  baseUrl: string;
  defaultModel: string;
  enabled: boolean;
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  source: "database" | "file";
};
```

Merge rules:

```ts
const providers = fileProviders.map((provider) => databaseByKey.get(provider.key) ?? provider);
const routes = Object.fromEntries(taskKinds.map((task) => [task, databaseRouteByTask.get(task) ?? fileRouteFor(task)]));
```

When `apiKey` is omitted, preserve the existing encrypted value. When `clearApiKey=true`, set `apiKeyCiphertext` and `apiKeyLast4` to `null`.

- [ ] **Step 5: Implement APIs using existing validation/error helpers**

Required contracts:

```text
GET  /api/settings/ai-providers
PUT  /api/settings/ai-providers/:key
POST /api/settings/ai-providers/:key/test
PUT  /api/settings/ai-routes/:task
```

Every route must use `parseJson`, `serialize`, and `errorResponse`. The connection test response is:

```ts
{ ok: boolean; provider: string; model: string; durationMs: number; message: string }
```

- [ ] **Step 6: Run unit and integration tests**

Run: `pnpm vitest run tests/unit/ai-settings/schemas.test.ts`

Expected: 2 tests pass.

Run: `DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test pnpm vitest run --config vitest.integration.config.ts tests/integration/ai-settings.test.ts`

Expected: encrypted persistence, redaction, fallback and routes pass.

- [ ] **Step 7: Commit settings APIs**

```bash
git add src/modules/ai-settings app/api/settings tests/unit/ai-settings/schemas.test.ts tests/integration/ai-settings.test.ts
git commit -m "feat(ai-settings): add provider and model configuration APIs"
```

---

### Task 3: Dynamic Gateway Routing

**Files:**

- Create: `src/ai/execution-config.ts`
- Modify: `src/ai/gateway.ts`
- Modify: `src/ai/provider-registry.ts`
- Modify: `tests/integration/ai-gateway.test.ts`
- Test: `tests/unit/ai/execution-config.test.ts`

**Interfaces:**

- Produces: `resolveAIExecutionConfig(projectId: string, task: TaskKind, override?: { provider?: string; model?: string }): Promise<AIExecutionConfig>`
- Produces: `AIExecutionConfig = { providerKey; type; baseUrl; model; apiKey?; source }`
- Consumes: dynamic execution config in `invokeAI`

- [ ] **Step 1: Write resolver precedence tests**

Cover this exact precedence:

```text
request provider/model override
> database task route
> config/ai-providers.json task route
```

Assert that a disabled database Provider returns `PROVIDER_DISABLED`, a missing credential returns `PROVIDER_CREDENTIAL_MISSING`, and `mock` requires no credential.

- [ ] **Step 2: Implement the execution config resolver**

The resolver must return:

```ts
export type AIExecutionConfig = {
  providerKey: string;
  type: "mock" | "anthropic" | "openai";
  baseUrl: string;
  model: string;
  apiKey?: string;
  source: "request" | "database" | "file";
};
```

Credential precedence is encrypted database key, then the configured environment variable. Do not include `apiKey` in logs or returned Gateway results.

- [ ] **Step 3: Refactor Provider construction**

Change `resolveAIProvider` to consume `AIExecutionConfig`:

```ts
export async function resolveAIProvider(config: AIExecutionConfig) {
  const override = overrides.get(config.providerKey);
  if (override) return override;
  if (config.type === "mock") return new MockProvider();
  if (!config.apiKey) throw new Error(`AI provider requires API key: ${config.providerKey}`);
  if (config.type === "anthropic") return new AnthropicProvider(config.providerKey, config.baseUrl, config.apiKey);
  return new OpenAICompatibleProvider(config.providerKey, config.baseUrl, config.apiKey);
}
```

- [ ] **Step 4: Update Gateway persistence**

`invokeAI` must use `execution.providerKey` and `execution.model` when creating and finishing AITask. Add `model?: string` to `GatewayRequest` so internal experiments can override the route without changing global settings.

- [ ] **Step 5: Run gateway regression tests**

Run: `pnpm vitest run tests/unit/ai/execution-config.test.ts`

Expected: precedence, disabled and credential cases pass.

Run: `DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test pnpm vitest run --config vitest.integration.config.ts tests/integration/ai-gateway.test.ts tests/integration/ai-settings.test.ts`

Expected: existing repair/retry behavior remains green and AITask stores the selected provider/model.

- [ ] **Step 6: Commit dynamic routing**

```bash
git add src/ai tests/unit/ai/execution-config.test.ts tests/integration/ai-gateway.test.ts tests/integration/ai-settings.test.ts
git commit -m "feat(ai-gateway): resolve workspace provider and model routes"
```

---

### Task 4: AI Settings User Interface

**Files:**

- Create: `app/settings/ai/page.tsx`
- Create: `src/components/ai-settings-console.tsx`
- Modify: `src/components/project-shell.tsx`
- Modify: `app/globals.css`
- Test: `tests/e2e/ai-settings.spec.ts`

**Interfaces:**

- Consumes: `GET /api/settings/ai-providers`
- Consumes: Provider and route PUT APIs
- Produces: `/settings/ai` configuration page

- [ ] **Step 1: Write a failing E2E test**

```ts
test("configures provider, model and task route without exposing a key", async ({ page }) => {
  await page.goto("/settings/ai");
  await expect(page.getByRole("heading", { name: "模型设置" })).toBeVisible();
  await page.getByRole("button", { name: "Claude" }).click();
  await page.getByLabel("默认模型").fill("claude-sonnet-4-5");
  await page.getByLabel("API Key").fill("sk-ant-e2e-secret");
  await page.getByRole("button", { name: "保存供应商" }).click();
  await expect(page.getByText("••••cret")).toBeVisible();
  await expect(page.getByText("sk-ant-e2e-secret")).toHaveCount(0);
  await page.getByLabel("故事理解模型").selectOption("claude:claude-sonnet-4-5");
  await expect(page.getByText("故事理解路由已保存")).toBeVisible();
});
```

- [ ] **Step 2: Implement the settings page structure**

The page must contain:

```text
模型运行状态
供应商卡片：Mock / Claude / OpenAI 兼容
字段：显示名、类型、Base URL、默认模型、启用状态、API Key
操作：保存供应商、测试连接、清除密钥
Agent 路由表：任务名称、供应商、模型、配置来源
```

API Key input is always empty after load. The page only renders `apiKeyMasked` returned by the server.

- [ ] **Step 3: Add navigation entry**

In `ProjectShell`, replace the non-clickable “项目设置” row with:

```tsx
<Link className={`nav-item ${pathname === "/settings/ai" ? "active" : ""}`} href="/settings/ai">
  <Settings2 size={17} /> 模型设置
</Link>
```

- [ ] **Step 4: Implement connection feedback**

Display four explicit states:

```text
未配置密钥
未测试
连接成功 · 模型名 · 耗时
连接失败 · 用户可理解的错误
```

Do not render raw upstream response bodies or stack traces.

- [ ] **Step 5: Run UI tests**

Run: `DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test AI_CREDENTIALS_ENCRYPTION_KEY=m3-e2e-key-with-at-least-32-characters pnpm playwright test tests/e2e/ai-settings.spec.ts`

Expected: settings save, redaction, route selection and refresh recovery pass.

- [ ] **Step 6: Commit the settings UI**

```bash
git add app/settings src/components/ai-settings-console.tsx src/components/project-shell.tsx app/globals.css tests/e2e/ai-settings.spec.ts
git commit -m "feat(ai-settings): add provider and model settings page"
```

---

### Task 5: Runtime Provider Transparency

**Files:**

- Create: `src/components/ai-provider-badge.tsx`
- Modify: `src/components/co-creation-canvas.tsx`
- Modify: `src/components/planning-editor.tsx`
- Modify: `src/modules/ai-tasks/lab-service.ts`
- Modify: `tests/e2e/m2-co-creation-canvas.spec.ts`
- Modify: `tests/e2e/m3-planning.spec.ts`

**Interfaces:**

- Consumes: public route summaries from settings API
- Produces: `AIProviderBadge({ provider, model, isMock })`

- [ ] **Step 1: Add failing E2E assertions**

In Mock E2E, assert:

```ts
await expect(page.getByText("模拟 AI")).toBeVisible();
await expect(page.getByText("mock-structured-v1")).toBeVisible();
```

After an AI task succeeds, assert the task detail still reports `provider=mock` and the configured model.

- [ ] **Step 2: Implement the badge**

```tsx
export function AIProviderBadge({ provider, model, isMock }: { provider: string; model: string; isMock: boolean }) {
  return <span className={`provider-badge ${isMock ? "mock" : "live"}`} title={`${provider} · ${model}`}>
    {isMock ? "模拟 AI" : provider} · {model}
  </span>;
}
```

- [ ] **Step 3: Place the badge beside AI actions**

Add the badge beside “让 AI 理解这段想法”、“生成关键决策”、“生成故事骨架”和“AI 生成整季规划”。 Do not add API Key or Base URL to these pages.

- [ ] **Step 4: Preserve full technical detail in AI Lab**

AI Lab must display provider, model, route source, Prompt version, Schema version, token, cost and duration. It must never include decrypted credentials.

- [ ] **Step 5: Run M2/M3 E2E regressions**

Run: `DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test pnpm playwright test tests/e2e/m2-co-creation-canvas.spec.ts tests/e2e/m3-planning.spec.ts`

Expected: provider badge is visible and existing creation flows pass.

- [ ] **Step 6: Commit provider transparency**

```bash
git add src/components src/modules/ai-tasks/lab-service.ts tests/e2e
git commit -m "feat(ai-ux): show active provider and model"
```

---

### Task 6: Real Provider Smoke Gate and Documentation

**Files:**

- Create: `tests/smoke/real-ai-provider.test.ts`
- Modify: `docs/MVP_REQUIREMENTS.md`
- Modify: `docs/TECHNICAL_DESIGN.md`
- Modify: `docs/DEVELOPMENT_PLAN.md`
- Modify: `功能清单.md`
- Modify: `测试用例.md`
- Modify: `项目结构.md`
- Modify: `README.md`

**Interfaces:**

- Consumes: configured real provider and `invokeAI`
- Produces: explicit non-CI real model smoke command and M3 gate

- [ ] **Step 1: Add an opt-in real provider smoke test**

```ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeStory } from "@/src/modules/co-creation/analyst-service";
import { setAIModelRoute } from "@/src/modules/ai-settings/service";
import { createProject } from "@/src/modules/projects/service";
import { prisma } from "@/src/shared/db/prisma";

const run = process.env.RUN_REAL_AI_SMOKE === "1" ? describe : describe.skip;

run("real AI provider smoke", () => {
  let projectId = "";

  beforeAll(async () => {
    const project = await createProject({
      name: `Real provider smoke ${Date.now()}`,
      sourceKind: "idea",
      sourceContent: "林晚在婚礼后台发现身份被替换，必须找到能被镜头表现的证据。",
      params: { targetEpisodeLength: 60, aspectRatio: "9:16", style: "二次元赛璐璐" },
    });
    projectId = project.id;
    await setAIModelRoute("story_analysis", {
      providerKey: process.env.REAL_AI_PROVIDER ?? "claude",
      model: process.env.REAL_AI_MODEL ?? "claude-sonnet-4-5",
    });
  });

  afterAll(async () => {
    if (projectId) await prisma.project.delete({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("returns a schema-valid understanding snapshot", async () => {
    const result = await analyzeStory(projectId);
    expect(result.workspace.analysisSnapshot).toBeTruthy();
    expect(result.task.provider).not.toBe("mock");
    expect(result.task.usage.outputTokens).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Document the smoke command**

```bash
RUN_REAL_AI_SMOKE=1 \
REAL_AI_PROVIDER=claude \
REAL_AI_MODEL=claude-sonnet-4-5 \
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test \
pnpm test:smoke:real
```

Expected: one real `story_analysis` AITask succeeds with non-zero token usage.

- [ ] **Step 3: Update requirement and architecture documents**

Document these final decisions:

```text
配置入口：/settings/ai
配置范围：默认 Workspace
配置粒度：Provider + 每个 Agent 的 Model
密钥：服务端加密保存，环境变量回退
文件配置：只读回退，不由 UI 改写
连接测试：显式触发，不自动消耗模型额度
创作者页面：必须标识 Mock 或真实 Provider
```

- [ ] **Step 4: Run the full quality gate**

Run:

```bash
pnpm prisma generate
pnpm typecheck
pnpm lint
pnpm test
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test pnpm test:integration
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test pnpm test:e2e
pnpm build
git diff --check
```

Expected: all static, unit, integration, E2E and build checks pass; real smoke remains opt-in.

- [ ] **Step 5: Commit documentation and smoke gate**

```bash
git add tests/smoke docs README.md 功能清单.md 测试用例.md 项目结构.md
git commit -m "docs(m3): require configurable AI providers and models"
```

---

## M3.0 Exit Criteria

- `/settings/ai` 可以新增或修改 Claude、OpenAI 兼容和 Mock Provider。
- 用户可以为每个 Agent 任务分别选择 Provider 和 Model。
- API Key 明文只存在于一次请求内，数据库只保存 AES-256-GCM 密文和末四位。
- GET API、页面、日志和 AITask 均不包含 API Key 明文。
- 数据库没有路由时自动回退到 `config/ai-providers.json`。
- Provider 被禁用、缺少密钥或模型为空时，AI 任务在调用前返回可理解错误。
- “测试连接”返回成功/失败、实际模型和耗时，不写业务实体。
- 共创页和规划页明确区分“模拟 AI”和真实 Provider。
- AI Lab 记录实际 provider/model 和路由来源。
- Mock 单元、集成和 E2E 不访问外网；真实模型测试必须显式设置 `RUN_REAL_AI_SMOKE=1`。

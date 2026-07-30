# WriterAgent Script Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让用户从已规划分集中生成可审阅、可锁定、可确认进入分镜的结构化单集剧本，并保证 AI 不覆盖锁定场景或已有镜头。

**Architecture:** 复用现有 `Scene` 数据模型和人工 `ScriptEditor`，新增 WriterAgent Schema、Prompt、Mock 输出与 `script` 业务服务。业务服务只组装整季规划、目标分集、相关角色、已有地点和视觉偏好，经统一 AI Gateway 生成结构化 Scene 数组，再通过单个 Prisma 事务更新未锁定场景；剧本确认与场景锁定使用独立 API，自动分镜仍留在 M3.3。

**Tech Stack:** Next.js 15 App Router、TypeScript、React 19、Prisma 6、PostgreSQL、Zod、Vitest、Playwright、现有 AI Gateway 与 `lockGuard`。

## Global Constraints

- 对齐 `FR-SCRIPT-001`、`FR-SCRIPT-002`、`FR-SCRIPT-004`；`FR-SCRIPT-003` LocalEditAgent 与完整撤销留到 M3.2b。
- WriterAgent 输出必须先通过 Zod Schema；无效输出不得写入 `Scene`。
- AI 输入只包含整季规划、目标分集、相关角色、可用地点和视觉偏好，不发送整个项目对象。
- 全部 Scene 写入必须在单个事务中完成；失败时不得留下半套场景。
- `Scene.contentStatus=locked` 的场景不得修改、删除或重排；字段级 `lockedFields` 由 `lockGuard` 保留。
- 分集下已有有效 Shot 时拒绝重新生成剧本，避免静默破坏下游内容。
- AI 只能引用已有角色和地点；未知引用不自动创建业务资产，映射时忽略并返回 warning。
- MockProvider 必须确定性输出，不访问网络；真实 Provider 继续通过 M3.0 工作空间路由解析。
- 用户必须显式确认剧本后进入分镜；确认只更新状态，不自动生成 Shot。
- 不新增数据库表和第三方依赖。

---

## File Map

**Create:**

- `src/ai/schemas/writer.ts`：WriterAgent 请求、输出 Schema 与版本号。
- `src/ai/prompts/writer.md`：结构化单集剧本系统提示词。
- `src/modules/script/service.ts`：上下文组装、AI 调用、Scene 事务映射、确认和场景锁定。
- `src/modules/script/schemas.ts`：生成、确认和场景锁定请求 Schema。
- `app/api/episodes/[id]/script/generate/route.ts`：生成或重生成未锁定场景。
- `app/api/episodes/[id]/script/confirm/route.ts`：确认单集剧本。
- `app/api/scenes/[id]/lock/route.ts`：锁定或解锁整个场景。
- `tests/unit/ai/writer.test.ts`：Writer Schema 与 MockProvider 测试。
- `tests/integration/script-generation.test.ts`：事务写入、锁定保护、未知引用、确认和下游保护。
- `tests/e2e/m3-script-generation.spec.ts`：规划到剧本生成、锁定、重生成、确认进入分镜。

**Modify:**

- `src/ai/providers/mock-provider.ts`：增加 `script_generation` 确定性 fixture。
- `app/projects/[projectId]/episodes/[episodeId]/script/page.tsx`：传入角色、地点、状态和 `script_generation` 运行模型。
- `src/components/script-editor.tsx`：AI 生成、Provider Badge、warnings、地点/角色、锁定和确认交互。
- `tests/e2e/m1-manual-loop.spec.ts`：人工剧本改为显式确认后进入分镜。
- `docs/DEVELOPMENT_PLAN.md`、`README.md`、`功能清单.md`、`测试用例.md`、`项目结构.md`：同步 M3.2 状态和门禁。

---

### Task 1: WriterAgent Contract, Prompt, and Deterministic Mock

**Files:**

- Create: `src/ai/schemas/writer.ts`
- Create: `src/ai/prompts/writer.md`
- Modify: `src/ai/providers/mock-provider.ts`
- Test: `tests/unit/ai/writer.test.ts`

**Interfaces:**

- Produces: `writerOutputSchema`
- Produces: `writerVersions`
- Produces: `WriterOutput`
- Consumes later: `invokeAI({ task: "script_generation", schema: writerOutputSchema })`

- [x] **Step 1: Write the failing WriterAgent contract test**

```ts
import { describe, expect, it } from "vitest";

import { MockProvider } from "@/src/ai/providers/mock-provider";
import { writerOutputSchema } from "@/src/ai/schemas/writer";

describe("WriterAgent", () => {
  it("returns a structured, duration-consistent episode script", async () => {
    const provider = new MockProvider();
    const response = await provider.invoke({
      task: "script_generation",
      model: "mock-structured-v1",
      system: "writer",
      input: {
        episodeSnapshot: { order: 1, title: "婚礼前夜", hook: "证据出现", goal: "找到证据", conflict: "苏蔓阻止林晚", mainPlot: "林晚追查身份", cliffhanger: "证据指向母亲" },
        seasonPlan: { arc: "追查被替换的人生" },
        relatedCharacters: [{ name: "林晚", role: "protagonist" }, { name: "苏蔓", role: "antagonist" }],
        availableLocations: [{ name: "婚礼后台" }],
        styleProfile: { templateName: "二次元赛璐璐", aspectRatio: "9:16" },
        targetDurationSec: 60,
      },
      jsonSchema: {},
    }, new AbortController().signal);
    const output = writerOutputSchema.parse(JSON.parse(response.content));
    expect(output.scenes.length).toBeGreaterThanOrEqual(3);
    expect(output.scenes.map((scene) => scene.order)).toEqual(output.scenes.map((_scene, index) => index + 1));
    expect(output.metrics.totalDurationSecEst).toBe(60);
    expect(output.scenes.flatMap((scene) => scene.characters)).toContain("林晚");
  });
});
```

- [x] **Step 2: Run the Writer test and verify RED**

Run: `pnpm vitest run tests/unit/ai/writer.test.ts`

Expected: FAIL because `src/ai/schemas/writer.ts` does not exist and MockProvider has no script fixture.

- [x] **Step 3: Implement the Writer output and request Schemas**

Create `src/ai/schemas/writer.ts`:

```ts
import { z } from "zod";

const writerSceneSchema = z.object({
  order: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  location: z.string().trim().min(1).max(160),
  time: z.string().trim().min(1).max(80),
  durationSecEst: z.number().int().min(1).max(300),
  characters: z.array(z.string().trim().min(1).max(120)).max(12),
  visualDescription: z.string().trim().min(1).max(20_000),
  actions: z.array(z.string().trim().min(1).max(2000)).max(30),
  dialogues: z.array(z.object({
    speaker: z.string().trim().min(1).max(120),
    line: z.string().trim().min(1).max(2000),
  })).max(50),
  narration: z.string().max(10_000).optional(),
  emotionalGoal: z.string().trim().min(1).max(5000),
});

export const writerOutputSchema = z.object({
  scenes: z.array(writerSceneSchema).min(1).max(20),
  metrics: z.object({
    totalDurationSecEst: z.number().int().positive(),
    dialogueDurationSecEst: z.number().int().min(0),
    suggestedShotCount: z.number().int().min(1).max(30),
  }),
  warnings: z.array(z.string().min(1).max(2000)).max(30),
}).superRefine((output, context) => {
  const orders = output.scenes.map((scene) => scene.order);
  if (!orders.every((order, index) => order === index + 1)) {
    context.addIssue({ code: "custom", path: ["scenes"], message: "场景顺序必须从 1 连续递增" });
  }
  const duration = output.scenes.reduce((total, scene) => total + scene.durationSecEst, 0);
  if (duration !== output.metrics.totalDurationSecEst) {
    context.addIssue({ code: "custom", path: ["metrics", "totalDurationSecEst"], message: "总时长必须等于场景时长之和" });
  }
});

export type WriterOutput = z.infer<typeof writerOutputSchema>;
export const writerVersions = {
  agent: "WriterAgent@2026-07-28",
  prompt: "writer@v1",
  schema: "writer-output@v1",
} as const;
```

- [x] **Step 4: Add the Writer prompt**

Create `src/ai/prompts/writer.md`:

```markdown
你是 WriterAgent，负责把目标分集规划转换为可以继续拆分镜头的结构化单集剧本。

必须严格按给定 JSON Schema 输出纯 JSON，不得输出 Markdown、解释或连续文章。
只使用输入中的角色和地点名称；不要创造未提供的人物、地点或关键道具。
每个场景必须包含明确画面、可执行动作、对白或旁白、情绪目标和预计时长。
场景顺序从 1 连续递增，所有场景预计时长之和必须等于 metrics.totalDurationSecEst。
总时长尽量控制在目标时长的 85%～115%；如果无法满足，在 warnings 中说明原因。
对白应短促、可表演，动作应能被后续拆成独立视频镜头。

目标时长：{{targetDurationSec}} 秒
视觉风格：{{style}}
画面比例：{{aspectRatio}}
```

- [x] **Step 5: Add a deterministic script fixture to MockProvider**

Add `scriptGenerationFixture(request)` in `src/ai/providers/mock-provider.ts`. It must:

```ts
function scriptGenerationFixture(request: ProviderRequest) {
  const target = Math.max(15, Number(request.input.targetDurationSec ?? 60));
  const characters = Array.isArray(request.input.relatedCharacters)
    ? request.input.relatedCharacters.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
  const names = characters.map((item) => String(item.name ?? "")).filter(Boolean);
  const locations = Array.isArray(request.input.availableLocations)
    ? request.input.availableLocations.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
  const location = String(locations[0]?.name ?? "未指定地点");
  const durations = [Math.floor(target * 0.25), Math.floor(target * 0.45)];
  durations.push(target - durations[0] - durations[1]);
  const protagonist = names[0] ?? "主角";
  const opponent = names[1] ?? "对手";
  const scenes = [
    { title: "钩子出现", visualDescription: "关键证据突然进入画面。", emotionalGoal: "警觉", action: `${protagonist}发现异常`, dialogue: "这不可能。" },
    { title: "冲突升级", visualDescription: "双方围绕证据正面对峙。", emotionalGoal: "压迫", action: `${opponent}试图夺走证据`, dialogue: "把它交给我。" },
    { title: "悬念收束", visualDescription: "新的线索把矛盾指向更亲近的人。", emotionalGoal: "震惊", action: `${protagonist}看清证据背面的名字`, dialogue: "原来你早就知道。" },
  ].map((scene, index) => ({
    order: index + 1,
    title: scene.title,
    location,
    time: index === 2 ? "稍后" : "夜",
    durationSecEst: durations[index],
    characters: names.slice(0, 2),
    visualDescription: scene.visualDescription,
    actions: [scene.action],
    dialogues: [{ speaker: index === 1 ? opponent : protagonist, line: scene.dialogue }],
    narration: "",
    emotionalGoal: scene.emotionalGoal,
  }));
  return {
    scenes,
    metrics: { totalDurationSecEst: target, dialogueDurationSecEst: Math.max(3, Math.round(target * 0.2)), suggestedShotCount: Math.max(8, Math.min(15, Math.round(target / 5))) },
    warnings: names.length === 0 ? ["当前分集没有已确认角色，生成后需要用户补充角色引用。"] : [],
  };
}
```

Route `request.task === "script_generation"` to this fixture before the generic input fallback.

- [x] **Step 6: Run the Writer unit test and full unit suite**

Run: `pnpm vitest run tests/unit/ai/writer.test.ts`

Expected: 1 test passes.

Run: `pnpm test`

Expected: all existing unit tests plus WriterAgent pass.

- [x] **Step 7: Commit the Writer contract**

```bash
git add src/ai/schemas/writer.ts src/ai/prompts/writer.md src/ai/providers/mock-provider.ts tests/unit/ai/writer.test.ts
git commit -m "feat(writer): add structured script agent contract"
```

---

### Task 2: Transactional Script Generation Service

**Files:**

- Create: `src/modules/script/schemas.ts`
- Create: `src/modules/script/service.ts`
- Test: `tests/integration/script-generation.test.ts`

**Interfaces:**

- Consumes: `writerOutputSchema`, `writerVersions`, `renderPrompt`, `invokeAI`, `lockGuard`
- Produces: `generateEpisodeScript(episodeId: string, input: unknown)`
- Produces: `confirmEpisodeScript(episodeId: string, input: unknown)`
- Produces: `setSceneLock(sceneId: string, input: unknown)`
- Produces: `scriptGenerateRequestSchema`, `scriptConfirmSchema`, `sceneLockSchema`

- [x] **Step 1: Write the failing script-generation integration test**

Create a project with one planned episode, two known characters and one known location. Call `generateEpisodeScript(episodeId, {})` and assert only observable service behavior:

```ts
const generated = await generateEpisodeScript(episodeId, {});
expect(generated.scenes).toHaveLength(3);
expect(generated.metrics.totalDurationSecEst).toBe(60);
expect(generated.scenes[0]).toMatchObject({ order: 1, durationEst: 15 });
expect(generated.scenes[0].characterIds).toEqual(expect.arrayContaining([protagonistId]));
expect(generated.scenes[0].locationId).toBe(locationId);
expect(generated.task).toMatchObject({ provider: "mock", model: "mock-structured-v1" });
```

- [x] **Step 2: Run the integration test and verify RED**

Run:

```bash
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test \
pnpm vitest run --config vitest.integration.config.ts tests/integration/script-generation.test.ts
```

Expected: FAIL because `src/modules/script/service.ts` does not exist.

- [x] **Step 3: Implement script request Schemas**

Create `src/modules/script/schemas.ts`:

```ts
import { z } from "zod";

export const scriptGenerateRequestSchema = z.object({});
export const scriptConfirmSchema = z.object({ confirmed: z.literal(true) });
export const sceneLockSchema = z.object({ locked: z.boolean() });
```

- [x] **Step 4: Implement minimal-context assembly**

In `src/modules/script/service.ts`, load the target Episode through its Project ownership and assemble:

```ts
{
  episodeSnapshot: { id, order, title, hook, goal, conflict, mainPlot, cliffhanger },
  seasonPlan: {
    arc,
    characterGrowth,
    foreshadowings,
    episodes: season.episodes.map(({ order, title, hook, goal, conflict, mainPlot, cliffhanger }) => ({ order, title, hook, goal, conflict, mainPlot, cliffhanger })),
  },
  relatedCharacters: project.characters
    .filter(character => episodeText.includes(character.name) || character.role !== "supporting")
    .slice(0, 8)
    .map(({ id, name, identity, role, personality, goal }) => ({ id, name, identity, role, personality, goal })),
  availableLocations: project.locations.slice(0, 20).map(({ id, name, description }) => ({ id, name, description })),
  styleProfile: { templateName, texture, colorLighting, composition, aspectRatio },
  targetDurationSec: episode.targetDuration,
}
```

Do not pass sources, relationships, other scenes, shots, API keys, or full Prisma records.

- [x] **Step 5: Invoke WriterAgent and map references without creating assets**

Call:

```ts
const result = await invokeAI({
  projectId,
  task: "script_generation",
  schema: writerOutputSchema,
  system: await renderPrompt("writer", { targetDurationSec: episode.targetDuration, style, aspectRatio }),
  input: context,
  contextRefs: [
    { type: "episode", id: episode.id, version: episode.updatedAt.toISOString() },
    { type: "season", id: season.id, version: season.updatedAt.toISOString() },
  ],
  hints: { temperature: 0.35, maxTokens: 7000 },
  versions: writerVersions,
});
```

Build exact-name maps for characters and locations. Unknown names must be omitted from `characterIds`/`locationId` and appended to returned warnings such as `未知角色“X”未写入场景引用`.

- [x] **Step 6: Persist all scenes in one transaction with lockGuard**

Before writing, reject when:

```ts
if (episode.contentStatus === "locked") throw new ApiError(409, "EPISODE_LOCKED", "分集已锁定，无法生成剧本");
if (activeShotCount > 0) throw new ApiError(409, "SCRIPT_HAS_SHOTS", "当前剧本已经进入分镜，不能静默重新生成");
```

Inside one `prisma.$transaction`:

1. Re-read active scenes ordered by `order`.
2. For each generated scene, update the existing same-order scene through `lockGuard`, or create a new Scene when the order is unused.
3. Include `contentStatus: ContentStatus.draft` in each generated patch so regenerated content must be reviewed again; a locked Scene rejects this field with the rest of its patch.
4. Preserve rejected locked fields and add a warning containing scene order and field names.
5. Existing extra scenes are soft-deleted only when `lockGuard(scene, { deletedAt, order })` accepts both fields; move them to unique archive orders above the current maximum before assigning active orders, and keep locked scenes active.
6. Set `project.lastStage = "script"`.
7. Return the persisted active scenes with active shots ordered.

Recompute returned metrics from persisted scenes rather than trusting model metrics:

```ts
const totalDurationSecEst = scenes.reduce((sum, scene) => sum + scene.durationEst, 0);
const dialogueDurationSecEst = Math.round(totalDialogueCharacters / 4);
const suggestedShotCount = Math.max(8, Math.min(15, Math.ceil(totalDurationSecEst / 5)));
```

- [x] **Step 7: Add locked-scene, unknown-reference, and downstream-protection behaviors one at a time**

Add and pass these integration tests as separate RED→GREEN cycles:

1. Lock scene 1, generate again, assert its title/content remain unchanged while unlocked scenes update.
2. Return an unknown character/location from a registered MockProvider override, assert no assets are created and warnings identify the omitted references.
3. Add one Shot, call generation, assert `SCRIPT_HAS_SHOTS` and all existing scenes remain unchanged.
4. Register a provider response that fails Writer Schema validation after Gateway repairs, assert the existing Scene set remains byte-for-byte unchanged. This verifies the public guarantee that a failed generation never leaves a partial replacement without coupling the test to Prisma internals.

- [x] **Step 8: Implement script confirmation and whole-scene lock**

`confirmEpisodeScript(episodeId, { confirmed: true })` must:

- require at least one active Scene;
- update Episode to `ContentStatus.confirmed` through `lockGuard`;
- update every non-locked Scene to `ContentStatus.confirmed` through `lockGuard`;
- remain idempotent;
- return `{ episodeId, contentStatus: "confirmed", sceneCount, totalDurationSecEst }`.

`setSceneLock(sceneId, { locked })` must validate ownership and set:

```ts
{ contentStatus: locked ? ContentStatus.locked : ContentStatus.confirmed }
```

Do not mutate `lockedFields` in this M3.2 slice.

- [x] **Step 9: Run the script integration test**

Run:

```bash
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test \
LOG_LEVEL=silent \
pnpm vitest run --config vitest.integration.config.ts tests/integration/script-generation.test.ts
```

Expected: generation, lock preservation, unknown references, downstream protection, transaction rollback and confirmation tests pass.

- [x] **Step 10: Commit the script service**

```bash
git add src/modules/script tests/integration/script-generation.test.ts
git commit -m "feat(script): generate transactional episode scripts"
```

---

### Task 3: Script Generation, Confirmation, and Lock APIs

**Files:**

- Create: `app/api/episodes/[id]/script/generate/route.ts`
- Create: `app/api/episodes/[id]/script/confirm/route.ts`
- Create: `app/api/scenes/[id]/lock/route.ts`
- Modify: `tests/integration/script-generation.test.ts`

**Interfaces:**

- Consumes: `generateEpisodeScript`, `confirmEpisodeScript`, `setSceneLock`
- Produces: `POST /api/episodes/:id/script/generate`
- Produces: `POST /api/episodes/:id/script/confirm`
- Produces: `PATCH /api/scenes/:id/lock`

- [x] **Step 1: Add a failing public API contract test**

Import the Route Handlers and exercise them with real `Request` objects:

```ts
const generateResponse = await generateRoute(new Request(`http://localhost/api/episodes/${episodeId}/script/generate`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}",
}), { params: Promise.resolve({ id: episodeId }) });
expect(generateResponse.status).toBe(200);
expect((await generateResponse.json()).scenes).toHaveLength(3);
```

Then call lock and confirm routes and assert the returned public DTOs; do not inspect route internals.

- [x] **Step 2: Run the API contract and verify RED**

Run the focused integration file. Expected: FAIL because the route modules do not exist.

- [x] **Step 3: Implement all three Route Handlers**

Every handler must use existing helpers:

```ts
const body = await parseJson(request, requestSchema);
return Response.json(serialize(await service((await context.params).id, body)));
```

Catch errors with `errorResponse(error)`. Do not expose raw AI output, stack traces, provider credentials or Prisma records that are not part of the public DTO.

- [x] **Step 4: Test invalid and protected API behavior**

Add assertions:

- invalid JSON returns `400 INVALID_JSON`;
- `{ confirmed: false }` returns `400 INVALID_REQUEST`;
- locking a missing Scene returns `404 SCENE_NOT_FOUND`;
- generating an Episode with Shots returns `409 SCRIPT_HAS_SHOTS`.

- [x] **Step 5: Run API and gateway regressions**

Run:

```bash
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test \
LOG_LEVEL=silent \
pnpm vitest run --config vitest.integration.config.ts \
tests/integration/script-generation.test.ts \
tests/integration/ai-gateway.test.ts
```

Expected: all script contracts and existing retry/route behavior pass.

- [x] **Step 6: Commit the APIs**

```bash
git add app/api/episodes app/api/scenes tests/integration/script-generation.test.ts
git commit -m "feat(script): expose generation and confirmation APIs"
```

---

### Task 4: Creator Script Review Experience

**Files:**

- Modify: `app/projects/[projectId]/episodes/[episodeId]/script/page.tsx`
- Modify: `src/components/script-editor.tsx`
- Modify: `app/globals.css`
- Create: `tests/e2e/m3-script-generation.spec.ts`
- Modify: `tests/e2e/m1-manual-loop.spec.ts`

**Interfaces:**

- Consumes: generation, confirmation and lock APIs from Task 3
- Consumes: `AIProviderBadge({ provider, model, isMock })`
- Produces: user journey `剧集规划 → AI 生成剧本 → 审阅/锁定 → 确认进入分镜`

- [x] **Step 1: Write the failing M3.2 E2E journey**

```ts
test("M3.2 单集剧本：AI 生成、锁定保留并确认进入分镜", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/projects/new");
  await page.getByLabel("项目名称").fill(`M3 Writer ${Date.now()}`);
  await page.getByLabel("故事创意").fill("林晚在婚礼后台发现身份被替换，必须在一分钟内拿到证据。");
  await page.getByRole("button", { name: "创建并进入 AI 共创" }).click();
  await page.getByRole("link", { name: "剧集规划" }).click();
  await page.getByRole("button", { name: "AI 生成整季规划" }).click();
  await expect(page.getByText("EP 01")).toBeVisible();
  await page.getByRole("link", { name: "编辑剧本" }).first().click();

  await expect(page.getByRole("heading", { name: /单集剧本/ })).toBeVisible();
  await expect(page.getByText("模拟 AI")).toBeVisible();
  await page.getByRole("button", { name: "AI 生成单集剧本" }).click();
  await expect(page.getByText("AI 已生成 3 个结构化场景")).toBeVisible();
  await expect(page.getByText("预计总时长").locator("..")).toContainText("60s");

  await page.getByLabel("场景标题").fill("用户锁定开场");
  await page.getByRole("button", { name: "锁定当前场景" }).click();
  await page.getByRole("button", { name: "重新生成未锁定场景" }).click();
  await expect(page.getByLabel("场景标题")).toHaveValue("用户锁定开场");

  await page.getByRole("button", { name: "确认剧本并进入分镜" }).click();
  await expect(page).toHaveURL(/\/shots$/);
});
```

- [x] **Step 2: Run the E2E and verify RED**

Run the focused Playwright file. Expected: FAIL because no AI script action exists.

- [x] **Step 3: Extend the server page with safe runtime props**

In the script page, pass only:

- Episode fields and active Scene DTOs;
- `project.characters` as `{ id, name }[]`;
- `project.locations` as `{ id, name }[]`;
- the public `script_generation` route summary from `getAISettings()`;
- Scene `contentStatus`, `lockedFields`, `locationId`, `characterIds`.

Never pass Provider API Key, ciphertext, Base URL or the full settings object to the client.

- [x] **Step 4: Add generation and runtime transparency**

At the page head:

- show `AIProviderBadge` for `script_generation`;
- show `AI 生成单集剧本` when no scenes exist;
- show `重新生成未锁定场景` when scenes exist;
- disable generation while the request is running;
- replace local scene state with the returned persisted scenes;
- display returned warnings without blocking editing.

- [x] **Step 5: Complete structured Scene editing**

Add existing-asset controls currently missing from the M1 editor:

- Location `<select>` bound to `locationId`;
- Character checkbox list bound to `characterIds`;
- preserve existing title, time, duration, visual description, actions, dialogues, narration and emotional goal fields;
- disable all current-scene fields when `contentStatus === "locked"`;
- show `锁定当前场景` / `解锁当前场景` and refresh the local Scene status from the API;
- call `await save.retry()` before locking so the current form value is persisted before the lock state changes.

- [x] **Step 6: Add explicit script confirmation**

Replace the unconditional next-step link with a button named `确认剧本并进入分镜`. The button:

1. calls `await save.retry()` to persist the currently selected Scene immediately instead of waiting for the debounce timer;
2. calls `POST /api/episodes/:id/script/confirm` with `{ confirmed: true }`;
3. navigates to `/projects/:projectId/episodes/:episodeId/shots` only after a successful response;
4. displays a user-readable error without navigation on failure.

Update `tests/e2e/m1-manual-loop.spec.ts` to use the explicit confirmation button after manual scene editing.

- [x] **Step 7: Add compact CSS for AI and lock states**

Use existing design tokens. Add only focused classes for:

```text
script-ai-actions
script-warning-list
scene-lock-state
scene-character-options
script-confirmation
```

Do not redesign the overall three-column ScriptEditor layout.

- [x] **Step 8: Run focused and regression E2E**

Run:

```bash
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test \
AI_CREDENTIALS_ENCRYPTION_KEY=m3-e2e-key-with-at-least-32-characters \
LOG_LEVEL=silent \
pnpm playwright test \
tests/e2e/m3-script-generation.spec.ts \
tests/e2e/m1-manual-loop.spec.ts \
tests/e2e/m3-planning.spec.ts
```

Expected: AI script journey, manual creation loop and planning journey pass.

- [x] **Step 9: Commit the creator experience**

```bash
git add app/projects src/components/script-editor.tsx app/globals.css tests/e2e
git commit -m "feat(script): add AI script review workflow"
```

---

### Task 5: Documentation and Full Quality Gate

**Files:**

- Modify: `README.md`
- Modify: `docs/DEVELOPMENT_PLAN.md`
- Modify: `功能清单.md`
- Modify: `测试用例.md`
- Modify: `项目结构.md`
- Modify: `docs/superpowers/plans/2026-07-28-writer-agent-script-generation.md`

**Interfaces:**

- Consumes: completed Tasks 1–4
- Produces: M3.2 completion record and repeatable validation commands

- [x] **Step 1: Update task tracking before final gate**

Mark these items only after their behavior passes:

- `FUNC-040` WriterAgent structured script generation → completed;
- `FUNC-041` Scene CRUD → keep completed and note location/character/lock review enhancement;
- `FUNC-043` duration metrics → completed with generated and persisted metrics;
- `FUNC-042` LocalEditAgent → remain pending for M3.2b.

- [x] **Step 2: Add test records**

Add:

- `TC-U017` WriterAgent Schema and deterministic Mock output;
- `TC-I012` script transaction, locked Scene, reference mapping and confirmation;
- `TC-E019` AI script generation, lock preservation and explicit confirmation.

- [x] **Step 3: Run the full quality gate**

```bash
pnpm prisma generate
pnpm typecheck
pnpm lint
pnpm test
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test \
AI_CREDENTIALS_ENCRYPTION_KEY=m3-integration-key-with-at-least-32-characters \
LOG_LEVEL=silent \
pnpm test:integration
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test \
AI_CREDENTIALS_ENCRYPTION_KEY=m3-e2e-key-with-at-least-32-characters \
LOG_LEVEL=silent \
pnpm test:e2e
DATABASE_URL=postgresql://depp@127.0.0.1:55433/ai_content_m3_test \
AI_CREDENTIALS_ENCRYPTION_KEY=m3-build-key-with-at-least-32-characters \
pnpm build
git diff --check
```

Expected: all static, unit, integration, E2E and production build checks pass.

- [x] **Step 4: Record the implementation result in this plan**

Add the actual unit/integration/E2E counts, build result, commit SHA and any deferred risks. Do not mark LocalEditAgent or real-provider content quality as complete.

- [x] **Step 5: Commit M3.2 documentation**

```bash
git add README.md docs 功能清单.md 测试用例.md 项目结构.md
git commit -m "docs(m3): close WriterAgent script generation slice"
```

---

## Implementation Result

- Completed on 2026-07-30 on branch `codex/m3-writer-agent`.
- Feature commits: `629b573` (Writer contract), `abd03dc` (transactional service and APIs), `a653a8f` (creator review workflow).
- Unit gate: 14 files, 28 tests passed.
- Integration gate: 10 files, 35 tests passed, including 8 Writer script-generation cases.
- E2E gate: 5 tests passed, including AI generation, lock preservation, explicit confirmation, and the M1 manual regression.
- TypeScript, ESLint, `git diff --check`, Prisma Client generation, and Next.js production build passed.
- Deferred by design: LocalEditAgent, undo history, automatic Storyboard generation, and real-provider content-quality evaluation.

---

## M3.2 Exit Criteria

- A selected Episode can generate at least one Schema-valid structured Scene through the configured `script_generation` route.
- Generated Scene duration, actions, dialogues, narration, emotional goal, characters and location are independently editable.
- Scene writes are atomic; a failure does not leave a partial episode script.
- Whole-scene and field locks prevent AI overwrite; locked scenes remain stable during regeneration.
- Unknown character/location references do not create assets and are visible as warnings.
- Episodes with existing Shots reject script regeneration before AI writes.
- Creator pages identify Mock or the real Provider/Model used for script generation.
- The user explicitly confirms the script before entering the Shot editor.
- AI task trace records actual Provider, Model, Prompt/Schema version and route source without credentials.
- LocalEditAgent, undo history and automatic Storyboard generation remain explicitly deferred to M3.2b/M3.3.

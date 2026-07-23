import { expect, test } from "@playwright/test";

test("M2 共创画布：创建后进入画布并恢复原始想法", async ({ page }) => {
  const initialIdea = "第一集必须从婚礼后台开始，但关键证据还没想好。";
  await page.goto("/projects/new");
  await page.getByLabel("项目名称").fill(`M2 E2E ${Date.now()}`);
  await page.getByLabel("故事创意").fill(initialIdea);
  await page.getByRole("button", { name: "创建并进入 AI 共创" }).click();

  await expect(page).toHaveURL(/\/projects\/[^/]+\/co-creation/);
  await expect(page.getByRole("heading", { name: "剧情决策画布" })).toBeVisible();
  await expect(page.getByLabel("原始故事想法")).toHaveValue(initialIdea);

  const updatedIdea = `${initialIdea} 女主最后可能主动放弃继承权。`;
  await page.getByLabel("原始故事想法").fill(updatedIdea);
  await page.getByRole("button", { name: "保存原始想法" }).click();
  await expect(page.getByRole("button", { name: "已保存原始想法" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("原始故事想法")).toHaveValue(updatedIdea);
  await page.getByRole("button", { name: "让 AI 理解这段想法" }).click();
  await expect(page.getByText("正在整理最小上下文")).toBeVisible();
  await expect(page.getByText("我理解的故事是这样")).toBeVisible();
  await expect(page.getByText("用户确定").first()).toBeVisible();
  await expect(page.getByText("AI 暂定").first()).toBeVisible();
  await expect(page.getByText("尚未决定").first()).toBeVisible();
  await page.getByRole("button", { name: "看依据" }).first().click();
  await expect(page.getByText("原文依据").first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("我理解的故事是这样")).toBeVisible();
  await expect(page.getByText("暂时没有需要你回答的问题")).toBeVisible();
});

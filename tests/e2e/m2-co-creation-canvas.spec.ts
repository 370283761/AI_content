import { expect, test } from "@playwright/test";

test("M2 共创画布：创建后进入画布并恢复原始想法", async ({ page }) => {
  const initialIdea = "第一集必须从婚礼后台开始，但关键证据还没想好。";
  await page.goto("/projects/new");
  await page.getByLabel("项目名称").fill(`M2 E2E ${Date.now()}`);
  await page.getByLabel("故事创意").fill(initialIdea);
  await page.getByRole("button", { name: "创建并进入 AI 共创" }).click();

  await expect(page).toHaveURL(/\/projects\/[^/]+\/co-creation/);
  await expect(page.getByRole("heading", { name: "剧情决策画布" })).toBeVisible();
  await expect(page.getByText("模拟 AI").first()).toBeVisible();
  await expect(page.getByText("mock-structured-v1").first()).toBeVisible();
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
  await page.getByRole("button", { name: "生成关键决策" }).click();
  await expect(page.getByText("DecisionAgent 正在筛选高影响缺口")).toBeVisible();
  await expect(page.getByText(/待处理 \d+ 题/)).toBeVisible();
  await expect(page.getByText("AI 推荐").first()).toBeVisible();
  await page.getByRole("button", { name: /用可拍摄的实物证据推动转折/ }).first().click();
  await expect(page.getByText("剧情方向已记录")).toBeVisible();
  await page.getByRole("button", { name: "生成故事骨架" }).click();
  await expect(page.getByText("故事骨架已生成")).toBeVisible();
  await expect(page.getByText("身份裂缝出现")).toBeVisible();
  await page.getByRole("button", { name: "允许 AI 暂定继续" }).click();
  await expect(page.getByText("详细设定草稿已生成")).toBeVisible();
  await expect(page.getByRole("link", { name: "查看项目设定" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("当前故事骨架")).toBeVisible();
  await expect(page.getByText(/已完成 \d+ 题/)).toBeVisible();
});

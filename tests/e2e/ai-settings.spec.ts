import { expect, test } from "@playwright/test";

test("配置供应商、连接测试与 Agent 模型路由，且不暴露 API Key", async ({ page }) => {
  const secret = "sk-ant-e2e-secret";
  await page.goto("/settings/ai");

  await expect(page.getByRole("heading", { name: "模型设置" })).toBeVisible();
  await page.getByRole("button", { name: "Claude" }).click();
  await page.getByLabel("默认模型").fill("claude-sonnet-4-5");
  await page.getByLabel("API Key").fill(secret);
  await page.getByRole("button", { name: "保存供应商" }).click();

  await expect(page.getByText("供应商设置已保存")).toBeVisible();
  await expect(page.getByText("••••cret")).toBeVisible();
  await expect(page.getByText(secret)).toHaveCount(0);

  await page.getByRole("button", { name: "测试连接" }).click();
  await expect(page.getByText(/连接失败|连接成功/)).toBeVisible();

  await page.getByLabel("故事理解供应商").selectOption("claude");
  await page.getByLabel("故事理解模型").fill("claude-sonnet-4-5");
  await page.getByRole("button", { name: "保存故事理解路由" }).click();
  await expect(page.getByText("故事理解路由已保存")).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Claude" }).click();
  await expect(page.getByText("••••cret")).toBeVisible();
  await expect(page.getByLabel("API Key")).toHaveValue("");
  await expect(page.getByLabel("故事理解供应商")).toHaveValue("claude");
  await expect(page.getByLabel("故事理解模型")).toHaveValue("claude-sonnet-4-5");

  // 恢复 Mock，避免本用例影响其余不访问真实模型的 E2E。
  await page.getByLabel("故事理解供应商").selectOption("mock");
  await page.getByLabel("故事理解模型").fill("mock-structured-v1");
  await page.getByRole("button", { name: "保存故事理解路由" }).click();
  await expect(page.getByText("故事理解路由已保存")).toBeVisible();
});

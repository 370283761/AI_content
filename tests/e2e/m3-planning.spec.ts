import { expect, test } from "@playwright/test";

test("M3 剧集规划：AI 生成整季并支持单集重生成", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/projects/new");
  await page.getByLabel("项目名称").fill(`M3 Planning ${Date.now()}`);
  await page.getByLabel("故事创意").fill("林晚在婚礼前夜发现身份被替换，必须找到证据夺回人生。");
  await page.getByRole("button", { name: "创建并进入 AI 共创" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/co-creation/);
  await page.getByRole("link", { name: "剧集规划" }).click();
  await expect(page.getByRole("heading", { name: "剧集规划" })).toBeVisible();
  await expect(page.getByText("模拟 AI")).toBeVisible();
  await expect(page.getByText("mock-structured-v1")).toBeVisible();
  await page.getByRole("button", { name: "AI 生成整季规划" }).click();
  await expect(page.getByText(/AI 已生成 6 集规划/)).toBeVisible();
  await expect(page.getByText("EP 01")).toBeVisible();
  await expect(page.getByText("婚礼前夜的证据")).toBeVisible();
  await page.getByRole("button", { name: "AI 重生成" }).first().click();
  await expect(page.getByText("第 1 集已重新生成")).toBeVisible();
});

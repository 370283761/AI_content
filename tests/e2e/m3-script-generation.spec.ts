import { expect, test } from "@playwright/test";

test("M3.2 单集剧本：AI 生成、锁定保留并确认进入分镜", async ({ page }) => {
  test.setTimeout(90_000);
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

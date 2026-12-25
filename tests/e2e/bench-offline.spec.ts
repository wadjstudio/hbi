import { test, expect } from "./fixture";

test.describe.configure({ timeout: 600000 });

test("corrects a bench shot offline and retains it after sync", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("coach@example.test");
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Enter SESEN" }).click();
  await page.waitForURL(/\/overview$/, { timeout: 240000 });
  const response = await page.goto("/matches/50000000-0000-4000-8000-000000000001?mode=bench", { timeout: 180000 });
  expect(response?.status()).toBe(200);
  const score = page.getByTestId("bench-home-score");
  await expect(score).toHaveText("0", { timeout: 90000 });
  let reopened = page;
  if (process.env.HBI_E2E_SERVER_MODE === "pages") {
    await page.getByRole("button", { name: "جهّز الدكة للعمل دون إنترنت", exact: true }).click();
    await expect(page.getByRole("link", { name: "افتح الدكة على الموبايل" })).toBeVisible({ timeout: 120000 });
    await page.close();
    await context.setOffline(true);
    reopened = await context.newPage();
    await reopened.setViewportSize({ width: 390, height: 844 });
    await reopened.goto("/mobile-bench");
  } else {
    await context.setOffline(true);
  }
  const offlineScore = reopened.getByTestId("bench-home-score");
  await expect(offlineScore).toHaveText("0");
  await reopened.getByRole("button", { name: "هدف لنا", exact: true }).click();
  await expect(offlineScore).toHaveText("1");
  await reopened.getByRole("button", { name: "تعديل التفاصيل", exact: true }).click();
  await reopened.getByLabel("النتيجة", { exact: true }).selectOption("miss");
  await reopened.getByLabel("منطقة التصويب").selectOption("lw");
  const coldLaunch = process.env.HBI_E2E_SERVER_MODE === "pages";
  if (coldLaunch) {
    await context.setOffline(false);
    await expect(reopened.getByRole("button", { name: "أعد الاتصال وزامن" })).toBeVisible();
    await expect(reopened.getByLabel("منطقة التصويب")).toHaveValue("lw");
  }
  await reopened.getByRole("button", { name: "حفظ التصحيح" }).click();
  await expect(offlineScore).toHaveText("0");
  const zone = reopened.getByText(/الجناح الأيسر/).last();
  await expect(zone).toBeVisible();
  if (coldLaunch) {
    reopened.once("dialog", (dialog) => void dialog.accept());
    await reopened.getByRole("button", { name: "أعد الاتصال وزامن" }).click();
  } else {
    await context.setOffline(false);
  }
  await expect(reopened.getByText(/\b0 بانتظار المزامنة/)).toBeVisible({ timeout: 90000 });
  await reopened.reload({ timeout: 180000 });
  await expect(offlineScore).toHaveText("0", { timeout: 90000 });
  await expect(zone).toBeVisible();
});

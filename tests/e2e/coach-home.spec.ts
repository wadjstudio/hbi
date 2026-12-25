import { test, expect } from "./fixture";

test("coach opens a team match from the Arabic mobile home", async ({
  page,
}, info) => {
  test.setTimeout(600000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("coach@example.test");
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Enter SESEN" }).click();
  await page.waitForURL(/\/overview$/, { timeout: 240000 });
  const home = page.getByRole("main");
  await expect(
    home.getByRole("heading", { name: "مباريات الفريق" }),
  ).toBeVisible();
  const sample = home
    .locator("details")
    .filter({ hasText: "تجربة التحليل · الأهلي والزمالك" });
  await expect(sample.locator("summary")).toBeVisible();
  await expect(sample).not.toHaveAttribute("open");
  const match = home.locator(
    'a[href="/matches/50000000-0000-4000-8000-000000000001"]',
  );
  await expect(match).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("coach-home-ar.png"),
    fullPage: true,
  });
  await match.click();
  await expect(page).toHaveURL(
    /\/matches\/50000000-0000-4000-8000-000000000001$/,
    { timeout: 240000 },
  );
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "اختيار فيديو من جهازي" }).click();
  expect(await (await picker).element().getAttribute("accept")).toBe("video/*");
});

import { expect, test } from "./fixture";

test.describe("Captain Board & Entry Surfaces", () => {
  test("login renders cyan CTA and password visibility toggle", async ({ page }) => {
    await page.goto("/login");
    const cta = page.getByRole("button", { name: /Enter SESEN/ });
    await expect(cta).toBeVisible();
    const bg = await cta.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe("rgb(16, 33, 45)");
    expect(bg).toMatch(/^rgb\(\d+,\s*(2\d\d|1\d\d),\s*(2\d\d|1\d\d)\)$/);

    const toggle = page.locator("button.sesen-password-toggle");
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.locator('input[type="text"][name="password"]')).toHaveCount(1);
  });

  test("mobile-bench renders branded onboarding card at 390x844", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/mobile-bench");
    await expect(page.getByRole("heading", { name: "دكة المباراة" })).toBeVisible();
    await expect(page.getByRole("link", { name: "افتح مساحة المدرب" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });

  test("captain-board loads 2D Konva canvas and toggles lazy 3D Arena without JS errors", async ({ page }) => {
    test.setTimeout(240000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/login");
    await page.getByLabel("Email").fill("coach@example.test");
    await page.getByLabel("Password").fill("test-password");
    await page.getByRole("button", { name: "Enter SESEN" }).click();
    await page.waitForURL(/\/overview$/, { timeout: 120000 });
    await page.goto("/captain-board");
    await expect(page.locator(".konvajs-content canvas").first()).toBeVisible();
    await page.getByRole("button", { name: "5:1 vs 3:3" }).or(page.getByRole("button", { name: "5:1 ضد 3:3" })).click();
    await page.getByRole("button", { name: /3D Arena/ }).click();
    await expect(page.locator("canvas").first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});

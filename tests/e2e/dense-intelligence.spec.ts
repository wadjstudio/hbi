import { test, expect } from "./fixture";
import { openPopulatedConsole } from "./open-populated-console";
import { verifyIntelligenceLayout } from "./intelligence-chart-assertions";
import { verifyPlayerLists } from "./player-list-assertions";

test("dense tactical intelligence retains the reference composition and all scoped evidence", async ({
  page,
  request,
}, testInfo) => {
  // Includes two complete player lists at each width/language; individual assertions stay bounded.
  test.setTimeout(420000);
  test.skip(
    !process.env.HBI_VISUAL_MATCH,
    "Requires explicitly supplied local footage",
  );
  await openPopulatedConsole(page, request, true);
  // A decoded paused video may not have painted its initial frame. Capture a known
  // source moment only after Chrome reports that the seeked frame reached the compositor.
  await page.locator("video").evaluate(
    (video: HTMLVideoElement) =>
      new Promise<void>((resolve, reject) => {
      const target = Math.min(12, video.duration / 2);
        const timer = window.setTimeout(
          () => reject(new Error("Preview frame was not painted")),
          15000,
        );
      const painted = (_: number, frame: VideoFrameCallbackMetadata) => {
        if (Math.abs(frame.mediaTime - target) < 0.1) {
          window.clearTimeout(timer);
          resolve();
        } else video.requestVideoFrameCallback(painted);
      };
      video.requestVideoFrameCallback(painted);
      video.currentTime = target;
      }),
  );
  for (const language of ["en", "ar"] as const) {
    if (language === "ar")
      await page.getByRole("button", { name: "العربية", exact: true }).click();
    const choose = (ar: string, en: string) => (language === "ar" ? ar : en);
    const insightCard = page.getByRole("region", {
      name: choose("استنتاجات بالأدلة", "Evidence-backed insights"),
      exact: true,
    });
    const patternCard = page.getByRole("region", {
      name: choose("أنماط الهجوم", "Attack patterns"),
      exact: true,
    });
    await expect(
      insightCard.locator(
        ".intelligence-list-preview .intelligence-evidence-action",
      ),
    ).toHaveCount(4);
    await expect(
      patternCard.locator(
        ".intelligence-list-preview .intelligence-evidence-action",
      ),
    ).toHaveCount(2);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: testInfo.outputPath(`dense-${language}-1672.png`),
      fullPage: true,
    });
    const summary = (await page.locator(".match-dashboard").boundingBox())!;
    await testInfo.attach(`dense-${language}-geometry`, {
      body: JSON.stringify({
        y: summary.y,
        bottom: summary.y + summary.height,
      }),
      contentType: "application/json",
    });
    expect(summary.y).toBeLessThan(760);
    expect(summary.y + summary.height).toBeLessThanOrEqual(941);
    for (const width of [1672, 1440, 1024, 768, 375]) {
      await page.setViewportSize({ width, height: 941 });
      await verifyIntelligenceLayout(page);
      await verifyPlayerLists(
        page,
        language === "ar",
        (width === 1672 && language === "en") ||
          (width === 375 && language === "ar")
          ? testInfo.outputPath(`players-${language}-${width}.png`)
          : undefined,
      );
      await insightCard
        .getByRole("button", {
          name: new RegExp(choose("عرض الكل", "View all")),
        })
        .click();
      const dialog = page.getByRole("dialog", {
        name: new RegExp(
          choose("استنتاجات بالأدلة", "Evidence-backed insights"),
        ),
      });
      const actions = dialog.locator(".intelligence-evidence-action");
      await expect(actions).toHaveCount(6);
      const box = (await dialog.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(941);
      await actions.last().scrollIntoViewIfNeeded();
      await page.screenshot({
        path: testInfo.outputPath(`dense-list-${language}-${width}.png`),
      });
      await actions.last().click();
      const evidence = page.locator(".workbench-evidence");
      await expect(evidence.locator("[data-event-id]")).toHaveCount(3);
      for (const number of [201, 203, 209])
        await expect(
          evidence.locator(
            `[data-event-id="a0000000-0000-4000-8000-${String(number).padStart(12, "0")}"]`,
          ),
        ).toHaveCount(1);
      await page
        .getByRole("button", {
          name: choose("إغلاق الأدلة", "Close evidence"),
          exact: true,
        })
        .click();
      await patternCard
        .getByRole("button", {
          name: new RegExp(choose("عرض الكل", "View all")),
        })
        .click();
      const patterns = page.getByRole("dialog", {
        name: new RegExp(choose("أنماط الهجوم", "Attack patterns")),
      });
      await expect(
        patterns.locator(".intelligence-evidence-action"),
      ).toHaveCount(6);
      await patterns.locator(".intelligence-evidence-action").last().click();
      await expect(evidence.locator("[data-event-id]")).toHaveCount(2);
      for (const number of [201, 203])
        await expect(
          evidence.locator(
            `[data-event-id="a0000000-0000-4000-8000-${String(number).padStart(12, "0")}"]`,
          ),
        ).toHaveCount(1);
      await page
        .getByRole("button", {
          name: choose("إغلاق الأدلة", "Close evidence"),
          exact: true,
        })
        .click();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
    }
    await page.setViewportSize({ width: 1672, height: 941 });
  }
});

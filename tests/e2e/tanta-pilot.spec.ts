import { test, expect } from "./fixture";

test.describe.configure({ timeout: 600000 });

test("Tanta coach sets up the first team and records a training session", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("coach@example.test");
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Enter SESEN" }).click();
  await page.waitForURL(/\/overview$/, { timeout: 240000 });
  const setup = page.getByRole("button", { name: "إعداد الفريق", exact: true });
  await setup.click();
  const wizard = page.getByRole("region", { name: "إعداد الفريق" });
  await wizard.getByRole("button", { name: "إعداد فريق طنطا الأول" }).click();
  await expect(wizard.getByText(/طارق حموده/)).toBeVisible();
  const asset = await page.request.get("/brand/tanta-crest.png");
  expect([asset.status(), asset.headers()["content-type"]]).toEqual([
    200,
    "image/png",
  ]);
  const crest = wizard.locator('[data-slot="team-crest"]');
  await expect(crest.locator("img"), await crest.innerHTML()).toBeAttached();
  await expect
    .poll(() =>
      crest.locator("img").evaluate((im: HTMLImageElement) => im.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({
    path: info.outputPath("tanta-setup.png"),
    fullPage: true,
  });
  await wizard.getByRole("button", { name: "أضف الفريق وتابع" }).click();
  await wizard.getByText("اقتراحات من ملف الفريق").click();
  const packet = {
    format: "sesen-team-v1",
    team: "طنطا",
    season: "2026",
    players: [{ name: "لاعب اختبار", review: true }],
    fixtures: [
      {
        number: 1,
        round: 1,
        page: 7,
        opponent: "خصم اختباري",
        home: false,
        startsAt: new Date(Date.now() + 3 * 86400000).toISOString(),
        venue: "صالة الاختبار",
      },
    ],
  };
  await wizard
    .locator("input[type=file]")
    .setInputFiles({
      name: "pilot.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(packet)),
    });
  await wizard.getByLabel("اختر اسمًا وراجعه ثم احفظه").selectOption("0");
  await expect(wizard.getByLabel("الاسم الأول")).toHaveValue("لاعب");
  await expect(wizard.getByLabel("باقي الاسم")).toHaveValue("اختبار");
  await wizard.getByRole("button", { name: "حفظ اللاعب" }).click();
  await expect(wizard.getByRole("status")).toContainText("أُضيف");
  await wizard.getByRole("button", { name: "التالي · المباراة" }).click();
  await expect(
    wizard.locator("#coach-opponents option[value='سموحة']"),
  ).toHaveCount(1);
  await expect(
    wizard.locator("#coach-opponents option[value='نادي طنطا الرياضي']"),
  ).toHaveCount(0);
  await wizard.getByLabel("اختر مباراة وراجع موعدها").selectOption("0");
  await expect(wizard.getByLabel("الصالة")).toHaveValue("صالة الاختبار");
  await expect(wizard.getByLabel("ملعب المباراة")).toHaveValue("away");
  await wizard.getByRole("button", { name: "حفظ المباراة" }).click();
  await expect(wizard.getByRole("status")).toContainText("حُفظت");
  await wizard.getByLabel("اختر مباراة وراجع موعدها").selectOption("0");
  await wizard.getByRole("button", { name: "حفظ المباراة" }).click();
  await expect(wizard.getByRole("status")).toContainText("موجودة بالفعل");
  await wizard.getByRole("button", { name: "إنهاء الإعداد" }).click();
  await page
    .getByLabel("اختر فريقك")
    .selectOption({ label: "نادي طنطا الرياضي" });
  const upcoming = page.getByRole("region", { name: "المباراة القادمة" });
  await expect(upcoming.getByText("خصم اختباري")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("tanta-home.png"),
    fullPage: true,
  });
  await page.getByRole("link", { name: "1 لاعبًا في القائمة" }).click();
  await page.waitForURL(/\/team\?team=/, { timeout: 180000 });
  await expect(
    page.getByRole("heading", { name: "قائمة اللاعبين" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /لاعب اختبار/ })).toBeVisible();
  await page.getByLabel("ابحث عن لاعب").fill("لا يوجد");
  await expect(
    page.getByRole("link", { name: /لاعب اختبار/ }),
  ).not.toBeVisible();
  await page.getByLabel("ابحث عن لاعب").fill("");
  await page.screenshot({
    path: info.outputPath("tanta-roster.png"),
    fullPage: true,
  });
  await page.goBack();
  await page
    .getByLabel("اختر فريقك")
    .selectOption({ label: "نادي طنطا الرياضي" });
  await upcoming.getByRole("link", { name: "جهّز المباراة" }).click();
  await expect(
    page.getByRole("link", { name: "افتح دكة المباراة" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "افتح دكة المباراة" }).click();
  await page.getByRole("button", { name: "هدف", exact: true }).click();
  await expect(page.getByText("آخر العلامات المسجّلة")).toBeVisible();
  await expect(page.getByTestId("bench-away-score")).toHaveText("1");
  await expect(page.getByTestId("bench-home-score")).toHaveText("0");
  await page.screenshot({
    path: info.outputPath("tanta-bench.png"),
    fullPage: true,
  });
  await page.reload();
  await expect(page.getByTestId("bench-away-score")).toHaveText("1");
  await page.getByRole("button", { name: "تراجع عن آخر إدخال" }).click();
  await expect(page.getByTestId("bench-away-score")).toHaveText("0");
  await page.goto("/overview");
  await page.getByRole("link", { name: "جهّز التدريب" }).click();
  await page
    .getByRole("combobox", { name: "الفريق", exact: true })
    .selectOption({ label: "نادي طنطا الرياضي" });
  await page.getByLabel("اسم الحصة").fill("تدريب العودة الدفاعية");
  await page.getByLabel("موعد التدريب").fill("2026-12-12T18:30");
  await page.getByRole("button", { name: "أضف الحصة" }).click();
  await page.getByRole("button", { name: "حاضر", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "حاضر", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByLabel("التمرين", { exact: true })
    .fill("الرجوع بعد فقد الكرة");
  await page.getByLabel("توجيه المدرب").fill("أغلق العمق");
  await page.getByRole("button", { name: "أضف التمرين" }).click();
  await page.getByRole("button", { name: "ابدأ الشرح في الملعب" }).click();
  await expect(
    page.getByRole("heading", { name: "الرجوع بعد فقد الكرة" }),
  ).toBeVisible();
});

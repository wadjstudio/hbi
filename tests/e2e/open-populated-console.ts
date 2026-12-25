import { expect, type APIRequestContext, type Page } from "@playwright/test";

export async function openPopulatedConsole(page: Page, request: APIRequestContext, dense = false) {
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("coach@example.test");
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Enter SESEN" }).click();
  await page.waitForURL(/\/overview$/, { timeout: 240000 });
  await expect(page.getByText("HBI Test Club").first()).toBeAttached({
    timeout: 90000,
  });
  await page.getByRole("button", { name: "English", exact: true }).click();
  const videoLab = page.getByRole("link", { name: "Video Lab", exact: true });
  await expect(videoLab).toHaveAttribute("href", "/video-lab");
  await page.goto("/video-lab", { waitUntil: "domcontentloaded", timeout: 240000 });
  const match = "50000000-0000-4000-8000-000000000001";
  await page.getByLabel("Match", { exact: true }).selectOption(match);
  await page
    .getByLabel("Select local video", { exact: false })
    .setInputFiles(process.env.HBI_VISUAL_MATCH!);
  const mock = `http://127.0.0.1:${process.env.HBI_MOCK_PORT || 54329}`;
  await expect
    .poll(async () => {
      const rows = (await (
        await request.get(`${mock}/rest/v1/analysis_sessions`)
      ).json()) as {
        match_id: string;
        is_primary: boolean;
        video_id: string | null;
      }[];
      return rows.some(
        (row) => row.match_id === match && row.is_primary && row.video_id,
      );
    })
    .toBe(true);
  expect(
    (
      await request.post(`${mock}/test/console-data`, { data: { dense } })
    ).ok(),
  ).toBe(true);
  await page.reload();
  await page.getByLabel("Match", { exact: true }).selectOption(match);
  await page
    .getByLabel(/Select local video|Relink/)
    .setInputFiles(process.env.HBI_VISUAL_MATCH!);
  await expect
    .poll(() =>
      page.locator("video").evaluate((v: HTMLVideoElement) => v.readyState),
    )
    .toBeGreaterThanOrEqual(2);
}

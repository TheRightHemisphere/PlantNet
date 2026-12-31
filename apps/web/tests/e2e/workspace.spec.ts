import { expect, test } from "@playwright/test";

test("loads the truthful identification setup state", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Identification is not configured yet" })
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "This starter does not identify plants or upload photos."
  );
});

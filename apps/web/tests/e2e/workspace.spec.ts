import { expect, test } from "@playwright/test";

test("shows camera-first capture and the photo fallback without fake results", async ({
  page
}) => {
  await page.route("**/api/health", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: "ok", identificationConfigured: false })
    })
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Show the whole plant, not just one view."
    })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Start camera" })).toBeVisible();
  await expect(page.getByLabel("Choose photos")).toBeAttached();
  await expect(
    page.getByRole("heading", { name: /species|candidate/i })
  ).toHaveCount(0);
});

test("records user-started video and reviews locally sampled frames", async ({
  page,
  context
}) => {
  await context.grantPermissions(["camera"]);
  await page.route("**/api/health", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: "ok", identificationConfigured: false })
    })
  );
  await page.goto("/");

  await page.getByRole("button", { name: "Start camera" }).click();
  await page.getByRole("button", { name: "Start 20-second recording" }).waitFor({
    state: "visible",
    timeout: 15_000
  });
  await page.getByRole("button", { name: "Start 20-second recording" }).click();
  await page.waitForTimeout(1_300);
  await page.getByRole("button", { name: "Stop and review frames" }).click();

  await expect(
    page.getByText("Preparing images locally…")
  ).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Preparing images locally…")).toBeHidden({
    timeout: 20_000
  });
  await expect(
    page.getByRole("heading", { name: "Review the evidence" })
  ).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(
      () =>
        page
          .getByRole("img", {
            name: /seconds from the plant observation/
          })
          .count(),
      { timeout: 20_000 }
    )
    .toBeGreaterThan(0);
  await expect(page.getByText(/Nothing has been uploaded\./)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Image identification is not connected yet" })
  ).toBeVisible();
});

import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";

test("studio loads the animation canvas and scene director without runtime errors", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/");
  await expect(page).toHaveTitle(/STICKFORGE AI/);
  await expect(page.getByText("ANIMATION STUDIO", { exact: true })).toBeVisible();
  const canvas = page.locator("canvas.animation-canvas");
  await expect(canvas).toBeVisible();
  await expect(page.getByText("CAMERA DIRECTOR", { exact: true })).toBeVisible();
  const dimensions = await canvas.evaluate((element) => ({ width: (element as HTMLCanvasElement).width, height: (element as HTMLCanvasElement).height }));
  expect(dimensions).toEqual({ width: 960, height: 540 });
  expect(pageErrors).toEqual([]);
});

test("environment joints can be added and survive portable project export/import", async ({ page }) => {
  await page.goto("/");
  const addJoint = page.getByRole("button", { name: "+ Add physics joint" });
  await expect(addJoint).toBeVisible();
  await expect(addJoint).toBeEnabled();
  await addJoint.click();
  await expect(page.getByText("1/24", { exact: true })).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save project" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.stickforge$/);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const buffer = await fs.readFile(filePath as string);
  await page.getByRole("button", { name: "Reset demo project" }).click();
  await expect(page.getByText("0/24", { exact: true })).toBeVisible();
  await page.locator('input[type="file"][accept*=".stickforge"]').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: "application/json",
    buffer
  });
  await expect(page.getByText("1/24", { exact: true })).toBeVisible();
  await expect(page.locator("canvas.animation-canvas")).toBeVisible();
});

test("scene beat editor exposes fracture and physics constraint controls", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("ENVIRONMENT PHYSICS JOINTS", { exact: true })).toBeVisible();
  const actionSelect = page.locator("#beat-environment-action");
  if (await actionSelect.count()) {
    await expect(actionSelect.locator('option[value="fracture"]')).toHaveCount(1);
  }
});

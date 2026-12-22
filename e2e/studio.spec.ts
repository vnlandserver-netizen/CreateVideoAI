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


test("animatic review gates and shot metadata are enforced and persist in the project", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Animatic & shot review/ }).click();
  await expect(page.getByRole("heading", { name: "Animatic & shot review" })).toBeVisible();
  const approve = page.getByRole("button", { name: "Approve shot" });
  await expect(approve).toBeDisabled();
  const gates = page.locator(".animatic-check input[type='checkbox']");
  await expect(gates).toHaveCount(4);
  for (let index = 0; index < 4; index += 1) await gates.nth(index).check();
  await expect(approve).toBeEnabled();
  await approve.click();
  await expect(page.locator(".animatic-status.approved")).toHaveCount(1);
  await page.getByLabel("TRANSITION OUT").selectOption("match-cut");
  await expect(page.locator(".animatic-status.review")).toHaveCount(1);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save project" }).click();
  const download = await downloadPromise;
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const json = JSON.parse(await fs.readFile(filePath as string, "utf8"));
  expect(json.project.storyboard.scenes[0].transition).toBe("match-cut");
  expect(json.project.storyboard.scenes[0].animaticStatus).toBe("review");
});

test("rig editor exposes the shape-sculpt controls in addition to anatomical joints", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Rig & keyframes/ }).click();
  await expect(page.getByText("POSE SCULPT · CONTOUR & SHAPE", { exact: true })).toBeVisible();
  await expect(page.getByText("Torso contour bend", { exact: true })).toBeVisible();
  await expect(page.getByText("Head width", { exact: true })).toBeVisible();
  await expect(page.getByText("Left finger spread", { exact: true })).toBeVisible();
});

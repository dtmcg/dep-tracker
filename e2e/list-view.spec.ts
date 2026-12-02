import { expect, test } from "playwright/test";
import { addDependency, bar, newProject, openFromList } from "./helpers.ts";

// List view: every item as a row, in the order work can happen, with its dates; selecting one opens its details
// and marks what it depends on and what needs it.
test("list view: rows in order of work, selection, details and labels, remembered", async ({ page }) => {
  const folder = await newProject(page, { start: "2026-11-02T09:00", root: "Release", work: "2d" });
  await addDependency(page, "Release", "Build", "3d");
  await addDependency(page, "Build", "Agree scope", "1d");
  await addDependency(page, "Release", "Write notes", "1d");
  await page.getByRole("button", { name: "Close details" }).click();

  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
  const list = page.getByRole("table", { name: "Work items" });
  await expect(list).toBeVisible();
  await expect(page.getByRole("group", { name: "Timeline" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Zoom in" })).toHaveCount(0);

  const titles = list.locator("tbody tr").locator("[data-testid=item-title]");
  await expect(titles).toHaveText(["Agree scope", "Write notes", "Build", "Release"]);
  const build = list.locator("tr", { hasText: "Build" });
  await expect(build).toContainText("3d");
  await expect(build).toContainText("Tue 3 Nov 2026");
  await expect(build).toContainText("Fri 6 Nov 2026");

  await list.getByRole("button", { name: "Build" }).click();
  await expect(page.getByRole("complementary", { name: "Details of Build" })).toBeVisible();
  await expect(build).toHaveAttribute("data-highlight", "selected");
  await expect(list.locator("tr", { hasText: "Agree scope" })).toHaveAttribute("data-highlight", "upstream");
  await expect(list.locator("tr", { hasText: "Release" })).toHaveAttribute("data-highlight", "downstream");
  await expect(list.locator("tr", { hasText: "Write notes" })).toHaveAttribute("data-highlight", "dimmed");

  // Edits show straight away
  const panel = page.getByRole("complementary", { name: "Details of Build" });
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Work time").fill("5d");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(build).toContainText("5d");

  // The choice is remembered, and the chart comes back
  await openFromList(page, folder);
  await expect(page.getByRole("table", { name: "Work items" })).toBeVisible();
  await page.getByRole("button", { name: "Time line view" }).click();
  await expect(bar(page, "Build")).toBeVisible();
});

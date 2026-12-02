import { expect, test } from "playwright/test";
import { addDependency, bar, newProject } from "./helpers.ts";

const box = async (page: import("playwright/test").Page, title: string) => (await bar(page, title).getByTestId("bar").boundingBox())!;

// Plan view is a dependency graph with no time axis: boxes in evenly spaced columns, each just left of what needs it.
test("plan view: a dependency graph with no time lines, zoom or time scale toggle", async ({ page }) => {
  await newProject(page, { start: "2026-11-02T09:00", root: "Release", work: "2d" });
  await addDependency(page, "Release", "Quick", "1h");
  await addDependency(page, "Release", "Slow", "30d");
  await addDependency(page, "Slow", "Order parts", "2d");
  await page.getByRole("button", { name: "Close details" }).click();

  await page.getByRole("button", { name: "Plan view" }).click();
  const [q, s, r, o] = [await box(page, "Quick"), await box(page, "Slow"), await box(page, "Release"), await box(page, "Order parts")];
  expect(Math.abs(q.x - s.x)).toBeLessThan(1); // both feed the root, so they share the column before it
  expect(r.x).toBeGreaterThan(q.x + q.width); // the root to the right, with room for the connectors
  expect(o.x + o.width).toBeLessThan(s.x); // a dependency of Slow, one column further left
  await expect(page.getByLabel("Time scale")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Zoom in" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Today" })).toHaveCount(0);
  await expect(page.getByTestId("today-marker")).toHaveCount(0);
  await expect(page.locator(".gantt-axis .tick")).toHaveCount(0);
  await expect(page.locator(".gridlines span")).toHaveCount(0);
  await expect(bar(page, "Quick").getByTestId("completion")).toBeVisible();

  // The time line view keeps its axis and zoom
  await page.getByRole("button", { name: "Time line view" }).click();
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
  await expect(page.locator(".gantt-axis .tick").first()).toBeVisible();
});

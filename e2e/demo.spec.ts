import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { expect, test } from "playwright/test";
import { addDependency, bar, details } from "./helpers.ts";

// The online demo is a static site (no backend), served by GitHub Pages under /dep-tracker/. Serve the built
// site the same way, with no /api at all, so the test proves it runs with nothing behind it.
const SITE = path.resolve("site");
const BASE = "/dep-tracker/";
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
let server: Server;
let url = "";

test.beforeAll(async () => {
  execFileSync("node", ["scripts/build-demo.mjs"], { stdio: "inherit" });
  server = createServer(async (req, res) => {
    const pathname = new URL(req.url ?? "/", "http://x").pathname;
    if (!pathname.startsWith(BASE)) return void res.writeHead(404).end();
    const file = pathname.slice(BASE.length) || "index.html";
    try {
      const body = await readFile(path.join(SITE, path.normalize(file).replace(/^(\.\.[/\\])+/, "")));
      res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  url = `http://127.0.0.1:${port}${BASE}`;
});
test.afterAll(() => server.close());

test("the demo opens the Mobile relaunch sample with no backend, and edits stay in memory", async ({ page }) => {
  const apiCalls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/")) apiCalls.push(r.url());
  });
  await page.goto(url);

  await expect(page.getByRole("heading", { name: "Mobile relaunch" })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("Online demo");
  await expect(bar(page, "QA sign-off")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export to CSV" })).toHaveCount(0);

  await addDependency(page, "QA sign-off", "Test plan", "1d");
  await expect(page.getByRole("status", { name: "Save status" })).toHaveText("Saved");

  await page.getByRole("button", { name: "Reset example" }).click();
  await expect(bar(page, "Test plan")).toHaveCount(0);

  await addDependency(page, "QA sign-off", "Another", "1d");
  await page.reload();
  await expect(bar(page, "Another")).toHaveCount(0);

  expect(apiCalls).toEqual([]);
});

test("the example picker swaps in each example and drops edits to the last one", async ({ page }) => {
  await page.goto(url);
  const picker = page.getByLabel("Example project");
  await expect(picker.locator("option")).toHaveCount(5);

  await picker.selectOption({ label: "Annual conference" });
  await expect(page.getByRole("heading", { name: "Annual conference" })).toBeVisible();
  await expect(bar(page, "Venue booked and confirmed")).toBeVisible();
  await expect(bar(page, "QA sign-off")).toHaveCount(0);

  await picker.selectOption({ label: "Pharma: tablet manufacturing line" });
  await expect(page.getByRole("heading", { name: "Install and qualify a tablet manufacturing line" })).toBeVisible();
  await expect(bar(page, "Line qualified and releasing GMP batches")).toBeVisible();
  await expect(page.getByText("Validation Engineer").first()).toBeVisible();
});

test("a pharma example's reference opens the other project, and Reset example brings back the picked one", async ({ page }) => {
  await page.goto(url);
  await page.getByLabel("Example project").selectOption({ label: "Pharma: tablet manufacturing line" });
  const panel = await details(page, "Cleanroom HVAC upgrade");
  await panel.getByRole("button", { name: "Open that project" }).click();
  await expect(page.getByRole("heading", { name: "Cleanroom HVAC upgrade" })).toBeVisible();
  await expect(bar(page, "HVAC qualified and handed over")).toBeVisible();

  await page.getByRole("button", { name: "Reset example" }).click();
  await expect(page.getByRole("heading", { name: "Install and qualify a tablet manufacturing line" })).toBeVisible();
});

test("Start new gives a project with only its success criteria node, which can be built up", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("button", { name: "Start new" }).click();
  const form = page.getByRole("form", { name: "Start a new project" });
  await form.getByLabel("Project name").fill("Office move");
  await form.getByLabel("Success criteria").fill("Everyone working from the new office");
  await form.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("heading", { name: "Office move" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(bar(page, "Everyone working from the new office")).toBeVisible();

  await addDependency(page, "Everyone working from the new office", "Sign lease", "3d");
  await expect(page.getByRole("article")).toHaveCount(2);

  // Reset returns the blank project, not the example that was open before
  await page.getByRole("button", { name: "Reset example" }).click();
  await expect(page.getByRole("heading", { name: "Office move" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
});

test.describe("on a phone-sized screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const inViewport = async (page: import("playwright/test").Page, locator: import("playwright/test").Locator) => {
    const box = await locator.boundingBox();
    expect(box, "element is rendered").not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390 + 0.5);
  };

  test("nothing overflows sideways, and every chart control is reachable", async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: "Mobile relaunch" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const toolbar = page.getByRole("toolbar", { name: "Timeline controls" });
    for (const name of ["Time line view", "Plan view", "List view", "Zoom out", "Zoom in", "Fit", "Today"]) {
      await inViewport(page, toolbar.getByRole("button", { name, exact: true }));
    }
    await inViewport(page, page.getByRole("button", { name: "Start new" }));
    await inViewport(page, page.getByRole("button", { name: "Reset example" }));
  });

  test("the chart is near the top, and labels and resources each take one scrollable row", async ({ page }) => {
    await page.goto(url);
    const chart = await page.getByRole("toolbar", { name: "Timeline controls" }).boundingBox();
    expect(chart!.y).toBeLessThan(844 * 0.75);
    const labels = page.getByRole("region", { name: "Label key" }).locator("ul");
    const pool = page.getByRole("region", { name: "Resource pool" });
    for (const strip of [labels, pool]) expect((await strip.boundingBox())!.height).toBeLessThan(70);
  });

  test("tapping an item opens its details as a sheet over the chart, which closes again", async ({ page }) => {
    await page.goto(url);
    await bar(page, "QA sign-off").tap();
    const panel = page.getByRole("complementary", { name: /QA sign-off/ });
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    expect(box.y).toBeGreaterThan(844 * 0.2);
    expect(box.y + box.height).toBeLessThanOrEqual(844 + 1);
    await inViewport(page, panel);
    // the chart is still on screen above it
    expect((await bar(page, "QA sign-off").boundingBox())!.y).toBeLessThan(box.y);
    await panel.getByRole("button", { name: /Close/ }).tap();
    await expect(panel).toHaveCount(0);
  });
});

test.describe("desktop layout (direction A)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("one slim top bar, labels and resources in a rail left of the chart, details on the right", async ({ page }) => {
    await page.goto(url);
    const top = page.getByRole("banner", { name: "App" });
    const picker = top.getByLabel("Example project");
    const style = top.getByLabel("Style");
    await expect(picker).toBeVisible();
    await expect(style).toBeVisible();
    const [pb, sb] = [(await picker.boundingBox())!, (await style.boundingBox())!];
    expect(Math.abs(pb.y + pb.height / 2 - (sb.y + sb.height / 2))).toBeLessThan(6); // one row
    expect((await top.boundingBox())!.height).toBeLessThan(100); // the controls row plus the one-line demo note

    const rail = page.getByRole("complementary", { name: "Labels and resources" });
    const chart = page.getByRole("toolbar", { name: "Timeline controls" });
    const [rb, cb] = [(await rail.boundingBox())!, (await chart.boundingBox())!];
    expect(rb.x + rb.width).toBeLessThanOrEqual(cb.x);
    expect(Math.abs(rb.y - cb.y)).toBeLessThan(4);
    await expect(rail.getByRole("region", { name: "Label key" })).toBeVisible();
    await expect(rail.getByRole("region", { name: "Resource pool" })).toBeVisible();
    // the chart starts in the top third of the screen
    expect(cb.y).toBeLessThan(900 / 3);

    await bar(page, "QA sign-off").click();
    const panel = page.getByRole("complementary", { name: "Details of QA sign-off" });
    const narrowed = (await chart.boundingBox())!;
    expect((await panel.boundingBox())!.x).toBeGreaterThanOrEqual(narrowed.x + narrowed.width - 1);
    expect(Math.abs((await rail.boundingBox())!.x - rb.x)).toBeLessThan(1); // the rail stays put
  });

  test("the chart is as tall as its content, not a fixed block with empty space below", async ({ page }) => {
    await page.goto(url);
    const scroll = page.getByRole("group", { name: "Timeline" });
    const outer = (await scroll.boundingBox())!.height;
    // axis + body: the height of what's actually drawn (plus a little for a scrollbar)
    const drawn = await scroll.evaluate((el) => [...el.children].reduce((h, c) => h + (c as HTMLElement).offsetHeight, 0));
    expect(outer).toBeLessThanOrEqual(drawn + 48);
  });
});

test.describe("plan view (direction C)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const within = async (outer: import("playwright/test").Locator, inner: import("playwright/test").Locator) => {
    const [o, i] = [(await outer.boundingBox())!, (await inner.boundingBox())!];
    return i.x >= o.x - 1 && i.y >= o.y - 1 && i.x + i.width <= o.x + o.width + 1 && i.y + i.height <= o.y + o.height + 1;
  };

  test("opens fitted, with the success criteria in view, on a dotted canvas with curved connectors", async ({ page }) => {
    await page.goto(url);
    await page.getByLabel("Example project").selectOption({ label: "Pharma: tablet manufacturing line" });
    await page.getByRole("button", { name: "Plan view" }).click();
    const scroller = page.getByRole("group", { name: "Timeline" });
    await expect(scroller).toHaveAttribute("data-view", "nodes");
    expect(await within(scroller, bar(page, "Line qualified and releasing GMP batches").getByTestId("bar"))).toBe(true);
    await expect(page.getByRole("button", { name: "Fit", exact: true })).toHaveAttribute("aria-pressed", "true");
    const bg = await scroller.evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(bg).toContain("radial-gradient");
    const paths = await page.locator("path.edge").evaluateAll((els) => els.map((e) => e.getAttribute("d") ?? ""));
    expect(paths.some((d) => /^M[\d.]+ [\d.]+ C/.test(d))).toBe(true);
    // no time-line-only controls
    await expect(page.getByLabel("Zoom level")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Today" })).toHaveCount(0);
  });

  test("zooms in and out, and Fit brings the whole plan back", async ({ page }) => {
    await page.goto(url);
    await page.getByLabel("Example project").selectOption({ label: "Pharma: tablet manufacturing line" });
    await page.getByRole("button", { name: "Plan view" }).click();
    const card = bar(page, "OQ: operational qualification").getByTestId("bar");
    const fitted = (await card.boundingBox())!.width;
    await page.getByRole("button", { name: "Zoom in" }).click();
    expect((await card.boundingBox())!.width).toBeGreaterThan(fitted + 5);
    await expect(page.getByRole("button", { name: "Fit", exact: true })).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.getByRole("button", { name: "Zoom out" }).click();
    expect((await card.boundingBox())!.width).toBeLessThan(fitted);
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    expect(Math.abs((await card.boundingBox())!.width - fitted)).toBeLessThan(1);
    // and the selection still works at any zoom
    await card.click();
    await expect(page.getByRole("complementary", { name: "Details of OQ: operational qualification" })).toBeVisible();
  });
});

test.describe("plan view on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("brings the selected item into view", async ({ page }) => {
    await page.goto(url);
    await page.getByLabel("Example project").selectOption({ label: "Pharma: tablet manufacturing line" });
    await page.getByRole("button", { name: "List view" }).tap();
    await page.getByRole("button", { name: "Factory acceptance test at the vendor" }).tap();
    await page.getByRole("button", { name: "Plan view" }).tap();
    const scroller = page.getByRole("group", { name: "Timeline" });
    const [o, i] = [(await scroller.boundingBox())!, (await bar(page, "Factory acceptance test at the vendor").getByTestId("bar").boundingBox())!];
    expect(i.x).toBeGreaterThanOrEqual(o.x - 1);
    expect(i.x + i.width).toBeLessThanOrEqual(o.x + o.width + 1);
  });
});

test("desktop rail: long resource names stay inside the rail, with their controls", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.getByLabel("Example project").selectOption({ label: "Pharma: tablet manufacturing line" });
  const rail = (await page.getByRole("complementary", { name: "Labels and resources" }).boundingBox())!;
  const expand = (await page.getByRole("button", { name: "Show Commissioning Technician resources" }).boundingBox())!;
  expect(expand.x + expand.width).toBeLessThanOrEqual(rail.x + rail.width);
});

test.describe("details panel (direction A)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("one main action, quiet secondary ones, and a neutral Limits", async ({ page }) => {
    await page.goto(url);
    await bar(page, "QA sign-off").click();
    const panel = page.getByRole("complementary", { name: "Details of QA sign-off" });
    const filled = async (name: string) =>
      panel.getByRole("button", { name, exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)");
    expect(await filled("Edit")).toBe(true);
    for (const name of ["Add dependency", "Add reference to another project", "Add resource requirement", "Delete item"]) {
      expect(await filled(name), name).toBe(false);
    }
    const limits = panel.getByRole("button", { name: "Limits" }).first();
    const [colour, danger] = await limits.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(document.documentElement).getPropertyValue("--danger")]);
    expect(colour).not.toBe(danger.trim());
    // the item's labels are chips, not text boxes
    const chip = panel.getByRole("region", { name: "Labels" }).locator("li", { hasText: "team:qa" });
    expect((await chip.boundingBox())!.width).toBeLessThan(160);
  });

  test("speaks of items, not nodes", async ({ page }) => {
    await page.goto(url);
    await expect(page.getByText(/\b8 items\b/)).toBeVisible();
    await bar(page, "QA sign-off").click();
    const panel = page.getByRole("complementary", { name: "Details of QA sign-off" });
    await expect(panel.getByRole("option", { name: "Choose an item…" })).toHaveCount(1);
    await expect(page.getByText(/\bnodes?\b/)).toHaveCount(0);
  });
});

test.describe("time line labels (direction A)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("titles sit inside bars wide enough for them, and outside labels hide the edges behind them", async ({ page }) => {
    await page.goto(url);
    await page.getByLabel("Example project").selectOption({ label: "Pharma: tablet manufacturing line" });
    const press = bar(page, "Tablet press delivered");
    await expect(press.locator(".bar-inner")).toHaveText("Tablet press delivered");
    await expect(press.locator(".bar-label .bar-title")).toHaveCount(0); // not said twice
    await expect(press.getByTestId("completion")).toBeVisible(); // the date is still there
    const fat = bar(page, "Factory acceptance test at the vendor");
    await expect(fat.locator(".bar-inner")).toHaveCount(0);
    await expect(fat.locator(".bar-label .bar-title")).toHaveText("Factory acceptance test at the vendor");
    const bg = await fat.locator(".bar-label").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe("rgba(0, 0, 0, 0)");
    // on hover, the whole label shows on its own backing, nothing spilling past it
    await bar(page, "OQ: operational qualification").locator(".bar").hover();
    const fits = await bar(page, "OQ: operational qualification").locator(".bar-label").evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(fits).toBe(true);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Project, schedule } from "@dep-tracker/domain";
import { listRows } from "./listView.ts";

const n = (id: string, title: string, workTime: string, extra = {}) => ({ id, title, workTime, labels: [], description: "", links: [], ...extra });

const project = (): Project => ({
  id: "p",
  name: "P",
  start: "2026-11-02T09:00:00.000Z",
  rootId: "r",
  nodes: [
    n("r", "Launch", "1d"),
    n("b", "Build", "3d", { labels: ["web"], resources: [{ typeName: "Dev", count: 2 }, { typeName: "Tester", count: 1 }] }),
    n("a", "Agree scope", "1d"),
    n("z", "Another start", "2d"),
  ],
  edges: [
    { dependentId: "r", dependencyId: "b" },
    { dependentId: "b", dependencyId: "a" },
    { dependentId: "r", dependencyId: "z" },
  ],
  resourceTypes: [{ name: "Dev", resources: [] }, { name: "Tester", resources: [] }],
});

describe("list view rows", () => {
  it("lists every item in the order work can happen: by start, then finish, then title", () => {
    const rows = listRows(project(), schedule(project()));
    // a and z both start at the project start; a finishes first. Then b, then the root.
    assert.deepEqual(rows.map((r) => r.id), ["a", "z", "b", "r"]);
  });

  it("gives each row its dates, work, labels, link counts and resources", () => {
    const p = project();
    const s = schedule(p);
    const b = listRows(p, s).find((r) => r.id === "b")!;
    assert.equal(b.start, s.nodes.b!.start);
    assert.equal(b.completion, s.nodes.b!.completion);
    assert.equal(b.workTime, "3d");
    assert.deepEqual(b.labels, ["web"]);
    assert.equal(b.dependsOn, 1);
    assert.equal(b.neededBy, 1);
    assert.equal(b.resources, "Dev ×2, Tester");
    assert.equal(listRows(p, s).find((r) => r.id === "r")!.dependsOn, 2);
  });

  it("puts items that can't be scheduled last, with their flags", () => {
    const p = project();
    p.nodes.push(n("c1", "Loop one", "1d"), n("c2", "Loop two", "1d"));
    p.edges.push({ dependentId: "c1", dependencyId: "c2" }, { dependentId: "c2", dependencyId: "c1" }, { dependentId: "r", dependencyId: "c1" });
    const rows = listRows(p, schedule(p));
    const last = rows.slice(-3).map((r) => r.id);
    assert.ok(last.includes("c1") && last.includes("c2"));
    assert.equal(rows.find((r) => r.id === "c1")!.start, null);
    assert.ok(rows.find((r) => r.id === "c1")!.flags.includes("cyclic"));
  });

  it("is the same every time", () => {
    assert.deepEqual(listRows(project(), schedule(project())), listRows(project(), schedule(project())));
  });
});

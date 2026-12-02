import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_VIEW, loadShowTimes, loadView, saveShowTimes, saveView, VIEWS } from "./viewMode.ts";

const memory = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
};

describe("view mode", () => {
  it("offers the time line view, plan view and list view, time line first", () => {
    assert.deepEqual(VIEWS.map((v) => v.id), ["timeline", "nodes", "list"]);
    assert.deepEqual(VIEWS.map((v) => v.name), ["Time line view", "Plan view", "List view"]);
    assert.equal(DEFAULT_VIEW, "timeline");
  });

  it("starts on the time line view", () => {
    assert.equal(loadView(memory()), "timeline");
  });

  it("remembers the choice", () => {
    const store = memory();
    saveView(store, "nodes");
    assert.equal(loadView(store), "nodes");
    saveView(store, "list");
    assert.equal(loadView(store), "list");
  });

  it("ignores a stored value it doesn't know", () => {
    assert.equal(loadView(memory({ "dep-tracker.view": "radar" })), "timeline");
  });

  it("carries on when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("no");
      },
      setItem: () => {
        throw new Error("no");
      },
    };
    assert.equal(loadView(blocked), "timeline");
    assert.doesNotThrow(() => saveView(blocked, "nodes"));
  });
});

describe("show times", () => {
  it("is off until switched on", () => {
    assert.equal(loadShowTimes(memory()), false);
  });

  it("remembers the choice", () => {
    const store = memory();
    saveShowTimes(store, true);
    assert.equal(loadShowTimes(store), true);
    saveShowTimes(store, false);
    assert.equal(loadShowTimes(store), false);
  });

  it("copes with storage that throws", () => {
    const broken = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    assert.equal(loadShowTimes(broken), false);
    assert.doesNotThrow(() => saveShowTimes(broken, true));
  });
});

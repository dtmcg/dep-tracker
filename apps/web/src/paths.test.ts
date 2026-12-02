import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { edgePath, roundedPath } from "./paths.ts";

describe("edge paths", () => {
  it("draws a straight line between two points", () => {
    assert.equal(roundedPath([[0, 0], [10, 0]]), "M0 0 L10 0");
  });

  it("rounds the corners of an elbow", () => {
    const d = roundedPath([[0, 0], [20, 0], [20, 20], [40, 20]], 6);
    assert.match(d, /^M0 0 L14 0 Q20 0 20 6 L20 14 Q20 20 26 20 L40 20$/);
  });

  it("in plan view, turns a one-column elbow into a single smooth curve", () => {
    assert.equal(edgePath([[0, 0], [32, 0], [32, 100], [64, 100]], "nodes"), "M0 0 C32 0 32 100 64 100");
  });

  it("in plan view, keeps a route that skips columns, with wider rounded corners", () => {
    const points: [number, number][] = [[0, 0], [32, 0], [32, 86], [300, 86], [300, 172], [332, 172]];
    assert.equal(edgePath(points, "nodes"), roundedPath(points, 14));
  });

  it("leaves the time line view's paths as they were", () => {
    const points: [number, number][] = [[0, 0], [8, 0], [8, 40], [60, 40]];
    assert.equal(edgePath(points, "timeline"), roundedPath(points));
  });
});

import { type CSSProperties, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { criticalEdges, dependenciesOf, dependentsOf, parseDuration, type Project, type Schedule } from "@dep-tracker/domain";
import { dashSeconds } from "./animation.ts";
import { useDateFormatter } from "./dateDisplay.tsx";
import { activeLabels as labelsOn, labelColour } from "./labels.ts";
import { DAY_MS, fitPxPerDay, layoutGantt, NODE_WIDTH, timeTicks, ZOOM_LEVELS } from "./layout.ts";
import { ItemList } from "./ItemList.tsx";
import { edgePath } from "./paths.ts";
import { activeResources as resourcesOn, resourceColour } from "./resources.ts";
import { loadView, saveView, VIEWS, type ViewMode } from "./viewMode.ts";

/** Roughly how wide a title is in a bar (12.5px, semibold), with the bar's padding. */
const titleWidth = (title: string) => title.length * 7 + 20;
const PLAN_MIN_SCALE = 0.5;
const PLAN_MAX_SCALE = 1.5;
/** Room to the right of the last bar for its title and date. */
const LABEL_SPACE = 320;
const AXIS_HEIGHT = 32;
/** Below this much room to its right, a bar's label is too short to read and the title is shown inside the bar instead. */
const SQUEEZED_LABEL = 56;

interface GanttProps {
  project: Project;
  schedule: Schedule;
  selectedId: string | null;
  /** Labels switched on in the label key. */
  activeLabels: Set<string>;
  /** Resource types switched on in the resource pool. */
  activeResources?: Set<string>;
  /** Whether dates show their hours and minutes (off by default). */
  showTimes: boolean;
  onShowTimes: (on: boolean) => void;
  onSelect: (id: string | null) => void;
  onConnect: (dependencyId: string, dependentId: string) => void;
}

type ZoomName = (typeof ZOOM_LEVELS)[number]["name"];

function nearestZoom(pxPerDay: number): ZoomName {
  return ZOOM_LEVELS.reduce((best, z) =>
    Math.abs(Math.log(z.pxPerDay / pxPerDay)) < Math.abs(Math.log(best.pxPerDay / pxPerDay)) ? z : best,
  ).name;
}

export function Gantt({ project, schedule, selectedId, activeLabels, activeResources = new Set(), showTimes, onShowTimes, onSelect, onConnect }: GanttProps) {
  const formatDate = useDateFormatter();
  const scroller = useRef<HTMLDivElement>(null);
  const [pxPerDay, setPxPerDay] = useState<number>(ZOOM_LEVELS[1].pxPerDay);
  const [view, setViewState] = useState<ViewMode>(() => loadView(window.localStorage));
  const setView = (next: ViewMode) => {
    setViewState(next);
    saveView(window.localStorage, next);
  };
  const nodesView = view === "nodes";
  const listView = view === "list";
  const layout = useMemo(() => layoutGantt(project, schedule, { pxPerDay, view }), [project, schedule, pxPerDay, view]);
  const scaled = layout.timeScaled;
  // Plan view has no time axis to zoom: the whole graph is scaled instead, fitted to the space until zoomed by hand.
  const [planScale, setPlanScale] = useState(1);
  const [planFit, setPlanFit] = useState(true);
  const zoomFactor = nodesView ? planScale : 1;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const ROW_HEIGHT = layout.rowHeight;
  const BAR_HEIGHT = layout.barHeight;
  // Room to leave to the right of the last bar or box: its label, or (plan view) the connector.
  const reserve = nodesView ? 24 : LABEL_SPACE;
  const titleOf = useMemo(() => new Map(project.nodes.map((n) => [n.id, n.title])), [project.nodes]);
  const nodeOf = useMemo(() => new Map(project.nodes.map((n) => [n.id, n])), [project.nodes]);
  // Selection: dependencies upstream, dependents downstream, the rest dimmed (FR-14, FR-16).
  const focus = useMemo(() => {
    if (!selectedId || !nodeOf.has(selectedId)) return null;
    return {
      up: dependenciesOf(project, selectedId),
      down: dependentsOf(project, selectedId),
      critical: criticalEdges(project, schedule, selectedId),
    };
  }, [project, schedule, selectedId, nodeOf]);
  const barHighlight = (id: string) =>
    !focus ? undefined : id === selectedId ? "selected" : focus.up.has(id) ? "upstream" : focus.down.has(id) ? "downstream" : "dimmed";
  const edgeHighlight = (dependencyId: string, dependentId: string) => {
    if (!focus) return undefined;
    if (focus.up.has(dependencyId) && (dependentId === selectedId || focus.up.has(dependentId))) return "upstream";
    if (focus.down.has(dependentId) && (dependencyId === selectedId || focus.down.has(dependencyId))) return "downstream";
    return "dimmed";
  };
  const dashDuration = (dependencyId: string) => {
    try {
      return `${dashSeconds(parseDuration(nodeOf.get(dependencyId)?.workTime ?? "")).toFixed(2)}s`;
    } catch {
      return "1s";
    }
  };
  const isCyclic = (id: string) => schedule.flags[id]?.includes("cyclic") ?? false;
  const stateOf = (id: string) =>
    isCyclic(id)
      ? "cyclic"
      : schedule.flags[id]?.includes("blockedByCycle")
        ? "blocked"
        : schedule.flags[id]?.includes("unresolved")
          ? "unresolved"
          : schedule.flags[id]?.includes("blockedByReference")
            ? "blocked-reference"
            : schedule.nodes[id]
              ? "ok"
              : "error";
  const noteFor = (id: string) =>
    ({
      cyclic: "cycle",
      blocked: "blocked by a cycle",
      unresolved: "other project can't be read",
      "blocked-reference": "waiting on another project",
    })[stateOf(id) as string] ?? "can't schedule";
  const xOf = useCallback((ms: number) => layout.axisOffset + ((ms - layout.origin) / DAY_MS) * pxPerDay, [layout.origin, layout.axisOffset, pxPerDay]);

  // "Fit" keeps the whole plan in view as nodes are added or the window changes, until you zoom by hand.
  const [fitMode, setFitMode] = useState(true);
  const [viewWidth, setViewWidth] = useState(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    setViewWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setViewWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [listView]);
  useLayoutEffect(() => {
    if (fitMode && viewWidth > 0) setPxPerDay(Math.max(0.5, fitPxPerDay(layout.spanMs, Math.max(200, viewWidth - reserve - layout.axisOffset - 8))));
  }, [fitMode, viewWidth, layout.spanMs, layout.axisOffset, reserve]);
  const fitPlan = useCallback(() => {
    const el = scroller.current;
    if (!el || !nodesView) return;
    const byWidth = (el.clientWidth - 24) / Math.max(1, layout.width + reserve);
    const byHeight = (window.innerHeight * 0.72 - 40) / Math.max(1, layout.height);
    const scale = Math.min(1, Math.max(PLAN_MIN_SCALE, Math.min(byWidth, byHeight)));
    setPlanScale(scale);
    // Too big to fit even at the smallest scale: show the selected item if there is one, else start at the
    // success criteria, on the right.
    requestAnimationFrame(() => {
      const chosen = selectedRef.current && el.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(selectedRef.current)}"]`);
      if (chosen) chosen.scrollIntoView({ block: "nearest", inline: "center" });
      else if (el.scrollWidth > el.clientWidth) el.scrollLeft = el.scrollWidth;
    });
  }, [nodesView, layout.width, layout.height, reserve]);
  useLayoutEffect(() => {
    if (nodesView && planFit && viewWidth > 0) fitPlan();
  }, [nodesView, planFit, viewWidth, fitPlan]);
  const zoomPlan = (by: number) => {
    setPlanFit(false);
    setPlanScale((s) => Math.min(PLAN_MAX_SCALE, Math.max(PLAN_MIN_SCALE / 2, Math.round((s + by) * 100) / 100)));
  };
  // Bring the selected item into view whenever it changes or the view does.
  useEffect(() => {
    if (!selectedId || listView) return;
    const el = scroller.current?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(selectedId)}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [selectedId, view, planScale, listView]);
  const fit = () => {
    setFitMode(true);
    const el = scroller.current;
    if (el) setPxPerDay(Math.max(0.5, fitPxPerDay(layout.spanMs, Math.max(200, el.clientWidth - reserve - layout.axisOffset - 8))));
  };
  const setZoom = (value: number | ((p: number) => number)) => {
    setFitMode(false);
    setPxPerDay(value);
  };

  const zoomIndex = ZOOM_LEVELS.findIndex((z) => z.name === nearestZoom(pxPerDay));
  const zoomTo = (index: number) => {
    const level = ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, Math.max(0, index))]!;
    setZoom(level.pxPerDay);
  };

  const now = Date.now();
  const todayX = xOf(now);
  const showToday = scaled && todayX >= 0 && todayX <= layout.width;
  const ticks = useMemo(
    () => (scaled ? timeTicks(layout.origin, layout.origin + (layout.width / pxPerDay) * DAY_MS, pxPerDay) : []),
    [scaled, layout.origin, layout.width, pxPerDay],
  );

  // Ctrl/Cmd + wheel zooms around the pointer.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setFitMode(false);
      setPxPerDay((p) => Math.min(4000, Math.max(0.5, p * (e.deltaY < 0 ? 1.2 : 1 / 1.2))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Drag on empty space pans; drag from a bar's handle connects (FR-10).
  const [link, setLink] = useState<{ from: string; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const el = scroller.current;
    if (!el || e.button !== 0) return;
    const body = el.querySelector<HTMLElement>(".gantt-body")!;
    const handle = target.closest<HTMLElement>("[data-connector-for]");
    if (handle) {
      e.preventDefault();
      const from = handle.dataset.connectorFor!;
      const origin = body.getBoundingClientRect();
      const r = handle.getBoundingClientRect();
      const x0 = (r.left + r.width / 2 - origin.left) / zoomFactor;
      const y0 = (r.top + r.height / 2 - origin.top) / zoomFactor;
      setLink({ from, x0, y0, x1: x0, y1: y0 });
      const move = (ev: PointerEvent) => {
        const o = body.getBoundingClientRect();
        setLink((l) => (l ? { ...l, x1: (ev.clientX - o.left) / zoomFactor, y1: (ev.clientY - o.top) / zoomFactor } : l));
      };
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        setLink(null);
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-node-id]");
        const to = over?.dataset.nodeId;
        if (to && to !== from) onConnect(from, to);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    if (target.closest("button, a, input, select, textarea")) return;
    // Touch and pen scroll the chart natively; dragging to pan is for the mouse.
    if (e.pointerType !== "mouse") return;
    const startX = e.clientX;
    const startY = e.clientY;
    const left = el.scrollLeft;
    const top = el.scrollTop;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 3) moved = true;
      el.scrollLeft = left - (ev.clientX - startX);
      el.scrollTop = top - (ev.clientY - startY);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.classList.remove("panning");
      if (!moved) onSelect(null);
    };
    el.classList.add("panning");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const scrollToToday = () => {
    const el = scroller.current;
    if (el && showToday) el.scrollLeft = Math.max(0, todayX - el.clientWidth / 2);
  };

  const width = layout.width + reserve;
  const barTop = (row: number) => row * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2;

  return (
    <div className="gantt">
      <div className="gantt-toolbar" role="toolbar" aria-label="Timeline controls">
        <div className="view-switch" role="group" aria-label="View">
          {VIEWS.map((v) => (
            <button key={v.id} className="ghost small" aria-pressed={view === v.id} onClick={() => setView(v.id)}>
              {v.name}
            </button>
          ))}
        </div>
        <label className="scale-toggle">
          <input type="checkbox" checked={showTimes} onChange={(e) => onShowTimes(e.target.checked)} />
          Exact times
        </label>
        {nodesView && (
          <>
            <button className="ghost small" aria-label="Zoom out" onClick={() => zoomPlan(-0.15)} disabled={planScale <= PLAN_MIN_SCALE / 2}>
              −
            </button>
            <span className="zoom-readout" aria-live="polite">
              {Math.round(planScale * 100)}%
            </span>
            <button className="ghost small" aria-label="Zoom in" onClick={() => zoomPlan(0.15)} disabled={planScale >= PLAN_MAX_SCALE}>
              +
            </button>
            <button className="ghost small" aria-pressed={planFit} onClick={() => (planFit ? fitPlan() : setPlanFit(true))}>
              Fit
            </button>
          </>
        )}
        {scaled && !listView && (
          <>
        <button className="ghost small" aria-label="Zoom out" onClick={() => zoomTo(zoomIndex + 1)} disabled={zoomIndex >= ZOOM_LEVELS.length - 1}>
          −
        </button>
        <select
          aria-label="Zoom level"
          value={nearestZoom(pxPerDay)}
          onChange={(e) => setZoom(ZOOM_LEVELS.find((z) => z.name === e.target.value)!.pxPerDay)}
        >
          {ZOOM_LEVELS.map((z) => (
            <option key={z.name} value={z.name}>
              {z.name}
            </option>
          ))}
        </select>
        <button className="ghost small" aria-label="Zoom in" onClick={() => zoomTo(zoomIndex - 1)} disabled={zoomIndex <= 0}>
          +
        </button>
        <button className="ghost small" onClick={fit} aria-pressed={fitMode}>
          Fit
        </button>
        <button className="ghost small" onClick={scrollToToday} disabled={!showToday}>
          Today
        </button>
          </>
        )}
      </div>

      {listView ? (
        <ItemList
          project={project}
          schedule={schedule}
          selectedId={selectedId}
          highlight={barHighlight}
          activeLabels={activeLabels}
          activeResources={activeResources}
          onSelect={onSelect}
        />
      ) : (
      <div className="gantt-scroll" ref={scroller} role="group" aria-label="Timeline" data-view={view} onPointerDown={onPointerDown}>
        <div className="gantt-axis" style={{ width: width * zoomFactor, height: scaled ? AXIS_HEIGHT : 8 }} aria-hidden="true">
          {ticks.map((t) => (
            <span key={t.ms} className="tick" style={{ left: xOf(t.ms) }}>
              {t.label}
            </span>
          ))}
        </div>
        <div className="gantt-body" style={{ width, height: Math.max(layout.height, ROW_HEIGHT), zoom: nodesView ? planScale : undefined }}>
          <div className="gridlines" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t.ms} style={{ left: xOf(t.ms) }} />
            ))}
          </div>
          {layout.bars.some((b) => !b.timed) && (
            <div className="untimed-band" style={{ top: layout.untimedFromRow * ROW_HEIGHT }} aria-hidden="true">
              <span>Can't be scheduled</span>
            </div>
          )}
          {showToday && <div className="today-marker" data-testid="today-marker" style={{ left: todayX }} title={`Now: ${formatDate(new Date(now).toISOString())}`} />}

          <svg className="edges" width={width} height={layout.height} aria-hidden="true">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="arrowhead" />
              </marker>
              <marker id="arrow-up" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="arrowhead up" />
              </marker>
              <marker id="arrow-down" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" className="arrowhead down" />
              </marker>
            </defs>
            {layout.edges.map((e) => {
              const highlight = edgeHighlight(e.dependencyId, e.dependentId);
              const critical = focus ? focus.critical.has(`${e.dependencyId}>${e.dependentId}`) : undefined;
              return (
              <path
                data-cyclic={String(isCyclic(e.dependencyId) && isCyclic(e.dependentId))}
                data-highlight={highlight}
                data-critical={critical === undefined ? undefined : String(critical)}
                style={highlight === "upstream" || highlight === "downstream" ? ({ "--dash-duration": dashDuration(e.dependencyId) } as CSSProperties) : undefined}
                key={`${e.dependencyId}>${e.dependentId}`}
                data-edge={`${e.dependencyId}>${e.dependentId}`}
                data-edge-dependency={titleOf.get(e.dependencyId)}
                data-edge-dependent={titleOf.get(e.dependentId)}
                className={isCyclic(e.dependencyId) && isCyclic(e.dependentId) ? "edge cyclic" : "edge"}
                data-unestimated={schedule.flags[e.dependencyId]?.includes("unestimated") ? "true" : undefined}
                d={edgePath(e.points, view)}
                markerEnd={`url(#arrow${highlight === "upstream" ? "-up" : highlight === "downstream" ? "-down" : ""})`}
              />
              );
            })}
            {link && <line className="edge linking" x1={link.x0} y1={link.y0} x2={link.x1} y2={link.y1} />}
          </svg>

          {layout.bars.map((b) => {
            const node = nodeOf.get(b.id)!;
            const times = schedule.nodes[b.id];
            const isRoot = b.id === project.rootId;
            const on = labelsOn(node, activeLabels);
            const titleInside = !nodesView && b.timed && b.width >= titleWidth(node.title);
            const needs = resourcesOn(node, activeResources);
            const ringColours = [...on.map((label) => labelColour(project, label)), ...needs.map((t) => resourceColour(project, t))];
            const rings = ringColours.map((colour, i) => `0 0 0 ${2 + i * 3}px ${colour}`).join(", ");
            return (
              <article
                key={b.id}
                aria-label={node.title}
                data-node-id={b.id}
                data-root={String(isRoot)}
                data-selected={selectedId === b.id}
                data-highlight={barHighlight(b.id)}
                data-labels-active={on.length ? on.join(" ") : undefined}
                data-resources-active={needs.length ? needs.join(" ") : undefined}
                data-timed={b.timed}
                data-view={view}
                data-reference={node.ref ? "true" : undefined}
                data-unestimated={schedule.flags[b.id]?.includes("unestimated") ? "true" : undefined}
                data-state={stateOf(b.id)}
                data-orphan={schedule.flags[b.id]?.includes("orphan") ? "true" : undefined}
                className="bar-row"
                style={{ left: b.x, top: barTop(b.row), height: BAR_HEIGHT }}
              >
                <button
                  className="bar-button"
                  aria-label={node.title}
                  title={node.title}
                  aria-pressed={selectedId === b.id}
                  onClick={() => onSelect(selectedId === b.id ? null : b.id)}
                >
                  <span className="bar" data-testid="bar" style={{ width: Math.max(b.width, 2), boxShadow: rings || undefined }}>
                    {nodesView ? (
                      <>
                        {node.labels.length > 0 && (
                          <span className="node-stripes" aria-hidden="true">
                            {node.labels.map((label) => (
                              <span key={label} style={{ background: labelColour(project, label) }} />
                            ))}
                          </span>
                        )}
                        <span className="node-title">{node.title}</span>
                        <dl className="node-facts">
                          {times && (
                            <div>
                              <dt>Start</dt>
                              <dd data-testid="node-start">{formatDate(times.start, { weekday: false })}</dd>
                            </div>
                          )}
                          <div>
                            <dt>Work</dt>
                            <dd data-testid="node-work">{node.ref ? "other project" : node.workTime.trim() || "not set"}</dd>
                          </div>
                          <div>
                            <dt>Done</dt>
                            <dd>
                              {times ? (
                                <time data-testid="completion" dateTime={times.completion}>
                                  {formatDate(times.completion, { weekday: false })}
                                </time>
                              ) : (
                                <span className="bar-note">{noteFor(b.id)}</span>
                              )}
                            </dd>
                          </div>
                        </dl>
                        {on.length > 0 && (
                          <span className="node-sub">
                            {on.map((label) => (
                              <span
                                key={label}
                                className="label-chip"
                                data-testid="active-label"
                                style={{ "--label-colour": labelColour(project, label) } as CSSProperties}
                              >
                                {label}
                              </span>
                            ))}
                          </span>
                        )}
                      </>
                    ) : (
                      /* The title goes inside the bar when it fits there, or when the next bar on the row leaves no
                         room for the label outside. */
                      (titleInside || (b.labelMax !== null && b.labelMax < SQUEEZED_LABEL && b.width >= 40)) && (
                        <span className="bar-inner" aria-hidden="true">
                          {node.title}
                        </span>
                      )
                    )}
                  </span>
                  {/* Inside the button, so a click here still selects; a drag from it connects (FR-10). */}
                  <span
                    className="connector"
                    data-testid="connector"
                    data-connector-for={b.id}
                    style={{ left: Math.max(b.width, 2) - 5 }}
                    title="Drag onto another bar to make it depend on this one"
                  />
                  {!nodesView && (
                  <span className="bar-label" style={b.labelMax === null ? undefined : { maxWidth: b.labelMax }}>
                    {!titleInside && <span className="bar-title">{node.title}</span>}
                    {times ? (
                      <time data-testid="completion" dateTime={times.completion}>
                        {formatDate(times.completion)}
                      </time>
                    ) : (
                      <span className="bar-note">{noteFor(b.id)}</span>
                    )}
                    {node.ref && <span className="bar-badge reference-badge">other project</span>}
                    {schedule.flags[b.id]?.includes("unestimated") && <span className="bar-badge unestimated-badge">no work time</span>}
                    {schedule.flags[b.id]?.includes("orphan") && <span className="bar-badge">not linked to the success criteria</span>}
                    {on.map((label) => (
                      <span
                        key={label}
                        className="label-chip"
                        data-testid="active-label"
                        style={{ "--label-colour": labelColour(project, label) } as CSSProperties}
                      >
                        {label}
                      </span>
                    ))}
                  </span>
                  )}
                </button>
              </article>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}

/** Polyline with softly rounded corners. */

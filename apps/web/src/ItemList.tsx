import type { Project, Schedule } from "@dep-tracker/domain";
import { useMemo } from "react";
import { useDateFormatter } from "./dateDisplay.tsx";
import { labelColour } from "./labels.ts";
import { listRows } from "./listView.ts";
import { activeResources as resourcesOn, resourceColour } from "./resources.ts";

interface ItemListProps {
  project: Project;
  schedule: Schedule;
  selectedId: string | null;
  /** "selected", "upstream", "downstream" or "dimmed" while something is selected. */
  highlight: (id: string) => string | undefined;
  /** Labels switched on in the label key: rows carrying one are marked in its colour. */
  activeLabels: Set<string>;
  /** Resource types switched on in the pool: rows needing one are marked in its colour. */
  activeResources: Set<string>;
  onSelect: (id: string | null) => void;
}

const NOTES: Record<string, string> = {
  cyclic: "in a cycle",
  blockedByCycle: "blocked by a cycle",
  unresolved: "other project can't be read",
  blockedByReference: "waiting on another project",
  unestimated: "no work time",
};

/** The list view: every item as a row, in the order work can happen. */
export function ItemList({ project, schedule, selectedId, highlight, activeLabels, activeResources, onSelect }: ItemListProps) {
  const formatDate = useDateFormatter();
  const rows = useMemo(() => listRows(project, schedule), [project, schedule]);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  return (
    <div className="item-list-scroll">
      <table className="item-list" aria-label="Work items">
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">Work</th>
            <th scope="col">Start</th>
            <th scope="col">Done</th>
            <th scope="col">Links</th>
            <th scope="col">Resources</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const node = project.nodes.find((n) => n.id === r.id)!;
            const marks = [
              ...r.labels.filter((l) => activeLabels.has(l)).map((l) => labelColour(project, l)),
              ...resourcesOn(node, activeResources).map((t) => resourceColour(project, t)),
            ];
            const needs = resourcesOn(node, activeResources);
            const notes = r.flags.map((f) => NOTES[f]).filter(Boolean);
            return (
              <tr
                key={r.id}
                data-node-id={r.id}
                data-highlight={highlight(r.id)}
                aria-selected={r.id === selectedId}
                data-resources-active={needs.length ? needs.join(" ") : undefined}
                style={marks.length ? { boxShadow: marks.map((c, i) => `inset ${4 + i * 4}px 0 0 ${c}`).join(", ") } : undefined}
              >
                <th scope="row" className="item-title-cell">
                  <button className="item-title" data-testid="item-title" onClick={() => onSelect(r.id === selectedId ? null : r.id)}>
                    {r.title}
                  </button>
                  <span className="item-meta">
                    {r.id === project.rootId && <span className="item-badge">success criteria</span>}
                    {r.reference && <span className="item-badge">other project</span>}
                    {notes.map((n) => (
                      <span key={n} className="item-badge warn">
                        {n}
                      </span>
                    ))}
                    {r.labels.map((l) => (
                      <span key={l} className="item-label">
                        <span className="dot" style={{ background: labelColour(project, l) }} aria-hidden="true" />
                        {l}
                      </span>
                    ))}
                  </span>
                </th>
                <td data-label="Work">{r.reference ? "—" : r.workTime || "not set"}</td>
                <td data-label="Start">{r.start ? <time dateTime={r.start}>{formatDate(r.start)}</time> : "—"}</td>
                <td data-label="Done">{r.completion ? <time dateTime={r.completion}>{formatDate(r.completion)}</time> : "—"}</td>
                <td data-label="Links" className="item-links">
                  {plural(r.dependsOn, "dependency", "dependencies")}, needed by {r.neededBy}
                </td>
                <td data-label="Resources">{r.resources || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

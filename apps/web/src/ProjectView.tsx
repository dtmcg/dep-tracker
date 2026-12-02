import { type FormEvent, useEffect, useRef, useState } from "react";
import { DetailsPanel } from "./DetailsPanel.tsx";
import { ShowTimesContext, useDateFormatter } from "./dateDisplay.tsx";
import { useFeatures } from "./features.tsx";
import { Gantt } from "./Gantt.tsx";
import { LabelKey } from "./LabelKey.tsx";
import type { StorageDescriptor } from "@dep-tracker/domain";
import { ResourcePool } from "./ResourcePool.tsx";
import type { Session } from "./useProjectSession.ts";
import { loadShowTimes, saveShowTimes } from "./viewMode.ts";

export function ProjectView(props: { session: Session; onOpenReference?: (storage: StorageDescriptor) => Promise<void> }) {
  const [showTimes, setShowTimesState] = useState(() => loadShowTimes(window.localStorage));
  const setShowTimes = (next: boolean) => {
    setShowTimesState(next);
    saveShowTimes(window.localStorage, next);
  };
  return (
    <ShowTimesContext.Provider value={showTimes}>
      <ProjectScreen {...props} showTimes={showTimes} onShowTimes={setShowTimes} />
    </ShowTimesContext.Provider>
  );
}

function ProjectScreen({
  session,
  onOpenReference,
  showTimes,
  onShowTimes,
}: {
  session: Session;
  onOpenReference?: (storage: StorageDescriptor) => Promise<void>;
  showTimes: boolean;
  onShowTimes: (on: boolean) => void;
}) {
  const formatDate = useDateFormatter();
  const features = useFeatures();
  const { resourcing } = features;
  const { snapshot, saveState, notice } = session;
  const { project } = snapshot;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const workspace = useRef<HTMLDivElement>(null);
  // On a phone the details open as a sheet over the bottom of the screen: bring the chart to the top so the
  // selected item stays in view above it.
  useEffect(() => {
    if (selectedId && window.matchMedia?.("(max-width: 640px)").matches) workspace.current?.scrollIntoView({ block: "start" });
  }, [selectedId]);
  const [exporting, setExporting] = useState(false);
  const [activeLabels, setActiveLabels] = useState<Set<string>>(new Set());
  const toggleLabel = (label: string) =>
    setActiveLabels((current) => {
      const next = new Set(current);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  const [activeResources, setActiveResources] = useState<Set<string>>(new Set());
  const toggleResource = (typeName: string) =>
    setActiveResources((current) => {
      const next = new Set(current);
      if (next.has(typeName)) next.delete(typeName);
      else next.add(typeName);
      return next;
    });
  const selected = project.nodes.find((n) => n.id === selectedId) ?? null;
  const hasRail = resourcing || project.nodes.some((n) => n.labels.length > 0) || Object.keys(project.labelColours ?? {}).length > 0;
  useUndoShortcuts(session);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key === "Escape" && !(target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <section aria-labelledby="project-name" className="project">
      <header className="project-header">
        <div>
          <h1 id="project-name">{project.name}</h1>
          <span className="meta">
            {project.nodes.length} node{project.nodes.length === 1 ? "" : "s"} · starts {formatDate(project.start)} ·{" "}
            {features.demo ? (
              <span>example, kept in memory</span>
            ) : (
              <span className="mono" title={snapshot.storage.path}>
                {{ csv: "CSV" }[snapshot.storage.kind]}: {snapshot.storage.path}
              </span>
            )}
          </span>
        </div>
        <div className="header-actions">
          <span role="status" aria-label="Save status" className={`save-state ${saveState.kind}`}>
            {saveState.kind === "saving" ? "Saving…" : saveState.kind === "error" ? "Not saved" : "Saved"}
          </span>
          <button className="ghost icon" onClick={session.undo} disabled={!session.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 14L4 9l5-5" />
              <path d="M4 9h11a5 5 0 010 10h-3" />
            </svg>
          </button>
          <button className="ghost icon" onClick={session.redo} disabled={!session.canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 14l5-5-5-5" />
              <path d="M20 9H9a5 5 0 000 10h3" />
            </svg>
          </button>
          {!features.demo && (
            <button className="ghost" onClick={() => setExporting((x) => !x)} aria-expanded={exporting}>
              Export to CSV
            </button>
          )}
          <button className="ghost" onClick={session.close}>
            {features.demo ? "Reset example" : "Close"}
          </button>
        </div>
      </header>

      {exporting && <ExportForm session={session} onDone={() => setExporting(false)} />}

      {saveState.kind === "error" && (
        <div className="error" role="alert">
          {saveState.message}
        </div>
      )}
      {notice && (
        <div className="notice" role="note">
          {notice}
        </div>
      )}

      {snapshot.schedule.cycles.length > 0 && (
        <CycleBanner cycles={snapshot.schedule.cycles} titleOf={(id) => project.nodes.find((n) => n.id === id)?.title ?? id} onSelect={setSelectedId} />
      )}

      {snapshot.schedule.projectCycles.length > 0 && (
        <section className="cycle-banner" role="region" aria-label="Project cycles">
          <strong>
            {snapshot.schedule.projectCycles.length === 1 ? "A loop between projects" : `${snapshot.schedule.projectCycles.length} loops between projects`} — the
            references below lead back to a project already in the chain, so the nodes that depend on them can't be scheduled.
          </strong>
          <ul>
            {snapshot.schedule.projectCycles.map(({ nodeId, path }) => (
              <li key={nodeId}>
                <button className="link-button" onClick={() => setSelectedId(nodeId)}>
                  {project.nodes.find((n) => n.id === nodeId)?.title ?? nodeId}
                </button>
                : {path.join(" → ")}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={["project-body", hasRail ? "with-rail" : "", selected ? "with-panel" : ""].join(" ").trim()}>
        {hasRail && (
          <aside className="rail" aria-label="Labels and resources">
            <LabelKey
              project={project}
              active={activeLabels}
              onToggle={toggleLabel}
              onColour={(label, colour) => session.apply([{ type: "setLabelColour", label, colour }])}
            />
            {resourcing && <ResourcePool project={project} active={activeResources} onToggle={toggleResource} onApply={session.apply} />}
          </aside>
        )}
        <div ref={workspace} className="chart-column">
          <Gantt
            project={project}
            schedule={snapshot.schedule}
            selectedId={selectedId}
            activeLabels={activeLabels}
            activeResources={activeResources}
            showTimes={showTimes}
            onShowTimes={onShowTimes}
            onSelect={setSelectedId}
            onConnect={(dependencyId, dependentId) => session.apply([{ type: "addEdge", dependentId, dependencyId }])}
          />
        </div>
        {selected && <DetailsPanel key={selected.id} node={selected} session={session} onClose={() => setSelectedId(null)} onOpenReference={onOpenReference} />}
      </div>
    </section>
  );
}

/** FR-27: write a CSV copy of the open project, whatever store it lives in. */
function ExportForm({ session, onDone }: { session: Session; onDone: () => void }) {
  const [folder, setFolder] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="inline-form export-form"
      aria-label="Export to CSV"
      onSubmit={async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await session.exportTo({ kind: "csv", path: folder });
          onDone();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="field grow">
        <label htmlFor="export-folder">CSV folder</label>
        <input id="export-folder" className="mono" type="text" value={folder} onChange={(e) => setFolder(e.target.value)} required placeholder="A new or empty folder" />
      </div>
      <div className="actions">
        <button type="submit" disabled={busy}>
          Export
        </button>
        <button type="button" className="ghost" onClick={onDone}>
          Cancel
        </button>
      </div>
      {error && (
        <p className="field-error wide" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** Lists each dependency cycle; its node names select the node (FR-4). */
function CycleBanner({ cycles, titleOf, onSelect }: { cycles: string[][]; titleOf: (id: string) => string; onSelect: (id: string) => void }) {
  return (
    <section className="cycle-banner" role="region" aria-label="Dependency cycles">
      <strong>
        {cycles.length === 1 ? "A dependency cycle" : `${cycles.length} dependency cycles`} — these nodes and everything that depends on
        them can't be scheduled until it is broken.
      </strong>
      <ul>
        {cycles.map((path) => (
          <li key={path.join(">")}>
            {path.map((id, i) => (
              <span key={`${id}-${i}`}>
                {i > 0 && " → "}
                <button className="link-button" onClick={() => onSelect(id)}>
                  {titleOf(id)}
                </button>
              </span>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo, outside text fields. */
function useUndoShortcuts(session: Session) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        session.undo();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        session.redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session]);
}

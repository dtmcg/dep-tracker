import { type CSSProperties, type FormEvent, useState } from "react";
import { describeAvailability, formatDuration, projectConsumption, type Command, type Project, type ResourceType, type TypeConsumption } from "@dep-tracker/domain";
import { ColourPopover } from "./LabelKey.tsx";
import { addInstance, cloneInstance, removeInstance, resourceColour, resourceLabel } from "./resources.ts";

interface ResourcePoolProps {
  project: Project;
  /** Types switched on: the items that need them are highlighted in the type's colour. */
  active: Set<string>;
  onToggle: (typeName: string) => void;
  onApply: (commands: Command[]) => void;
}

/**
 * The project's resource pool (Resourcing feature). Like the label key: click a type to highlight the items that
 * need it, in its colour, and pick that colour from its ▾. The ▸ beside it opens the type's instances.
 */
export function ResourcePool({ project, active, onToggle, onApply }: ResourcePoolProps) {
  const types = project.resourceTypes ?? [];
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [definingType, setDefiningType] = useState(false);
  const consumption = projectConsumption(project);
  const toggle = (name: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  return (
    <section className="resource-pool" role="region" aria-label="Resource pool">
      <div className="resource-head">
        <span className="label-key-title">Resources</span>
        <ul>
          {types.map((type) => (
            <li key={type.name} style={{ "--label-colour": resourceColour(project, type.name) } as CSSProperties}>
              <button className="label-toggle" aria-pressed={active.has(type.name)} onClick={() => onToggle(type.name)}>
                <span className="key-name">{type.name}</span> <span className="key-count">({type.resources.length})</span>
              </button>
              <button
                className="label-swatch"
                aria-label={`Colour for ${type.name}`}
                aria-expanded={editing === type.name}
                onClick={() => setEditing(editing === type.name ? null : type.name)}
              />
              <button
                className="resource-expand"
                aria-label={`Show ${type.name} resources`}
                aria-expanded={open.has(type.name)}
                title={`${type.name} resources`}
                onClick={() => toggle(type.name)}
              />
              {editing === type.name && (
                <ColourPopover
                  label={type.name}
                  colour={resourceColour(project, type.name)}
                  onPick={(colour) => onApply([{ type: "setResourceColour", typeName: type.name, colour }])}
                  onClose={() => setEditing(null)}
                />
              )}
            </li>
          ))}
        </ul>
        {!definingType && (
          <button className="ghost small" onClick={() => setDefiningType(true)}>
            Add resource type
          </button>
        )}
        {definingType && (
          <TypeForm
            existing={types}
            onSave={(name) => {
              onApply([{ type: "addResourceType", name }]);
              setOpen((current) => new Set(current).add(name));
              setDefiningType(false);
            }}
            onCancel={() => setDefiningType(false)}
          />
        )}
      </div>
      {types.filter((t) => open.has(t.name)).map((type) => (
        <TypePanel key={type.name} type={type} onApply={onApply} use={consumption.find((c) => c.typeName === type.name)} />
      ))}
    </section>
  );
}

function TypeForm({ existing, onSave, onCancel }: { existing: ResourceType[]; onSave: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("A resource type needs a name");
    if (existing.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())) return setError(`There is already a resource type "${trimmed}"`);
    onSave(trimmed);
  };
  return (
    <form className="resource-form" aria-label="New resource type" onSubmit={submit}>
      <input aria-label="Resource type name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Developer" />
      <button type="submit" className="small">
        Save
      </button>
      <button type="button" className="ghost small" onClick={onCancel}>
        Cancel
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}

function TypePanel({ type, onApply, use }: { type: ResourceType; onApply: (commands: Command[]) => void; use?: TypeConsumption }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="resource-panel" role="group" aria-label={`${type.name} resources`}>
      <p className="resource-use" data-testid="type-consumption">
        {!use || use.items === 0
          ? "No work items need this yet."
          : `Work items use ${formatDuration(use.totalMs)} of ${type.name.toLowerCase()} time across ${use.items} item${use.items === 1 ? "" : "s"}${
              use.unestimated ? ` (${use.unestimated} with no work time yet)` : ""
            }.`}
      </p>
      {type.resources.length === 0 && <p className="resource-empty">No {type.name.toLowerCase()} resources yet.</p>}
      <ul className="resource-list">
        {type.resources.map((resource) => (
          <li key={resource.id} data-testid="resource-instance">
            <span className="resource-name">{resourceLabel(type, resource)}</span>
            <span className="resource-available" data-testid="resource-available">
              {describeAvailability(resource)}
            </span>
            {(
              <span className="resource-actions">
                <button
                  className="ghost small icon"
                  aria-label={`Add another like ${resourceLabel(type, resource)}`}
                  title="Add another with the same details"
                  onClick={() => onApply([cloneInstance(type, resource)])}
                >
                  +
                </button>
                <button
                  className="ghost small icon"
                  aria-label={`Remove ${resourceLabel(type, resource)}`}
                  title="Remove this one"
                  onClick={() => onApply([removeInstance(type, resource)])}
                >
                  −
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {(
        <div className="resource-add">
          {adding ? (
            <InstanceForm
              type={type}
              onSave={(command) => {
                onApply([command]);
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <>
              <button className="ghost small icon" aria-label={`Add ${type.name}`} title={`Add a ${type.name.toLowerCase()}`} onClick={() => setAdding(true)}>
                +
              </button>
              <button
                className="link-button small"
                onClick={() => {
                  if (type.resources.length === 0 || window.confirm(`Remove ${type.name} and its ${type.resources.length} resource(s)?`)) {
                    onApply([{ type: "removeResourceType", name: type.name }]);
                  }
                }}
              >
                Remove type
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function InstanceForm({ type, onSave, onCancel }: { type: ResourceType; onSave: (command: Command) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [available, setAvailable] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    try {
      onSave(addInstance(type.name, { name, available }));
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <form className="resource-form" aria-label={`New ${type.name}`} onSubmit={submit}>
      <label>
        Name
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Available time
        <input value={available} onChange={(e) => setAvailable(e.target.value)} placeholder="blank = always available" />
      </label>
      <button type="submit" className="small">
        Save
      </button>
      <button type="button" className="ghost small" onClick={onCancel}>
        Cancel
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}

import type { Project, Schedule } from "@dep-tracker/domain";

export interface ListRow {
  id: string;
  title: string;
  labels: string[];
  workTime: string;
  /** Null when the item couldn't be scheduled (a cycle, an unreadable reference). */
  start: string | null;
  completion: string | null;
  dependsOn: number;
  neededBy: number;
  /** "Developer ×2, Tester" */
  resources: string;
  reference: boolean;
  flags: string[];
}

/**
 * The list view's rows: every item, in the order work can happen (earliest start, then earliest finish, then
 * title), with anything that couldn't be scheduled at the end. Pure, so the order is the same every time.
 */
export function listRows(project: Project, schedule: Schedule): ListRow[] {
  const dependsOn = new Map<string, number>();
  const neededBy = new Map<string, number>();
  for (const e of project.edges) {
    dependsOn.set(e.dependentId, (dependsOn.get(e.dependentId) ?? 0) + 1);
    neededBy.set(e.dependencyId, (neededBy.get(e.dependencyId) ?? 0) + 1);
  }
  const rows = project.nodes.map((n): ListRow => {
    const timed = schedule.nodes[n.id];
    return {
      id: n.id,
      title: n.title,
      labels: n.labels,
      workTime: n.workTime,
      start: timed?.start ?? null,
      completion: timed?.completion ?? null,
      dependsOn: dependsOn.get(n.id) ?? 0,
      neededBy: neededBy.get(n.id) ?? 0,
      resources: (n.resources ?? []).map((r) => (r.count > 1 ? `${r.typeName} ×${r.count}` : r.typeName)).join(", "),
      reference: n.ref !== undefined,
      flags: schedule.flags[n.id] ?? [],
    };
  });
  const key = (r: ListRow) => [r.start === null ? 1 : 0, r.start ?? "", r.completion ?? "", r.title.toLocaleLowerCase(), r.id] as const;
  return rows.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! < kb[i]! ? -1 : 1;
    return 0;
  });
}

/** How the project is shown: bars sized by work time on a time line, a dependency graph of uniform boxes, or a list. */
export const VIEWS = [
  { id: "timeline", name: "Time line view" },
  { id: "nodes", name: "Plan view" },
  { id: "list", name: "List view" },
] as const;
export type ViewMode = (typeof VIEWS)[number]["id"];
export const DEFAULT_VIEW: ViewMode = "timeline";
const KEY = "dep-tracker.view";

export interface ViewStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadView(storage: ViewStorage): ViewMode {
  try {
    const saved = storage.getItem(KEY);
    return VIEWS.find((v) => v.id === saved)?.id ?? DEFAULT_VIEW;
  } catch {
    return DEFAULT_VIEW;
  }
}

export function saveView(storage: ViewStorage, view: ViewMode): void {
  try {
    storage.setItem(KEY, view);
  } catch {
    // The choice just won't outlast this tab.
  }
}

const TIMES_KEY = "dep-tracker.showtimes";

/** Whether dates show their hours and minutes. Off until switched on. */
export function loadShowTimes(storage: ViewStorage): boolean {
  try {
    return storage.getItem(TIMES_KEY) === "on";
  } catch {
    return false;
  }
}

export function saveShowTimes(storage: ViewStorage, on: boolean): void {
  try {
    storage.setItem(TIMES_KEY, on ? "on" : "off");
  } catch {
    // The choice just won't outlast this tab.
  }
}

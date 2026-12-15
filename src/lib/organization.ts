import { compareDated, withDates } from "./order.ts";
import type { Todo } from "./todos.ts";

export type Layout = {
  tabs: string[];
  pinned: string[];
  orders: Record<string, string[]>;
  compact: boolean;
  round: boolean;
  collapsed: string[];
};

export const layoutKey = "nocom.layout.v1";
const ids = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === "string");

export function readLayout(): Layout {
  try {
    const data = JSON.parse(localStorage.getItem(layoutKey) ?? "null");
    if (ids(data?.tabs) && ids(data.pinned) && typeof data.compact === "boolean" &&
        data.orders && typeof data.orders === "object" && Object.values(data.orders).every(ids)) {
      return { ...data, round: data.round === true, collapsed: ids(data.collapsed) ? data.collapsed : [] };
    }
  } catch { /* A lista continua disponível sem armazenamento da webview. */ }
  return { tabs: [], pinned: [], orders: {}, compact: false, round: false, collapsed: [] };
}

export function move(ids: string[], from: string, to: string) {
  const a = ids.indexOf(from);
  const b = ids.indexOf(to);
  if (a < 0 || b < 0 || a === b) return ids;
  const result = ids.slice();
  result.splice(a, 1);
  result.splice(b, 0, from);
  return result;
}

export function ranked<T extends { id: string }>(items: T[], order?: string[]) {
  if (!Array.isArray(order) || !order.length) return items;
  const rank = new Map(order.map((id, i) => [id, i]));
  return [...items].sort((a, b) =>
    (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length));
}

export function organize(items: Todo[], today: string, dayFirst: boolean,
  pinned: Set<string>, order?: string[]) {
  const dated = withDates(items, today, dayFirst).sort(compareDated);
  const sorted = ranked(dated.map(({ todo }) => todo), order);
  const group = (item: Todo) => item.done ? 2 : pinned.has(item.id) ? 0 : 1;
  return sorted.sort((a, b) => group(a) - group(b));
}

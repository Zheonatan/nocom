import { EmptyState } from "@/components/EmptyState";
import { useEffect, useState } from "react";
import { ArrowRight, Pin, RotateCcw, History, ListChecks } from "lucide-react";
import { listHistory, listTodos, reopenTodo, type Tab, type Todo } from "@/lib/todos";
import { t } from "@/lib/i18n";
import { organize, type Layout } from "@/lib/organization";
import { Button } from "@/components/ui/button";

type Props = {
  tabs: Tab[];
  layout: Layout;
  today: string;
  dayFirst: boolean;
  onOpen: (item: Todo) => void;
};

export function Overview({ tabs, layout, today, dayFirst, onOpen }: Props) {
  const [history, setHistory] = useState(false);
  const [items, setItems] = useState<Todo[] | null>(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let current = true;
    setItems(null);
    setError(false);
    void Promise.all([...tabs.map((tab) => listTodos(tab.id)), ...(history ? [listHistory()] : [])])
      .then((lists) => {
        if (!current) return;
        const unique = new Map(lists.flat().map((item) => [item.id, item]));
        const rows = [...unique.values()].filter((item) => item.done === history);
        if (history) rows.sort((a, b) => (b.done_at ?? b.created_at) - (a.done_at ?? a.created_at));
        setItems(rows);
      }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [tabs, history]);

  const pins = new Set(layout.pinned);
  const groups = history ? [{ id: "history", name: "", rows: items ?? [] }] : tabs.map((tab) => ({
    ...tab,
    rows: organize((items ?? []).filter((item) => item.tab_id === tab.id),
      today, dayFirst, pins, layout.orders[tab.id]),
  }));

  async function select(item: Todo) {
    if (!history) return onOpen(item);
    setSaving(true);
    try {
      onOpen(await reopenTodo(item.id));
    } catch {
      setSaving(false);
      setError(true);
    }
  }

  return (
    <div className="px-1">
      <div className="sticky top-0 z-10 flex gap-1 bg-card py-1">
        {[false, true].map((past) => (
          <Button key={String(past)} type="button" variant="ghost" size="xs"
            aria-pressed={history === past} disabled={saving}
            className="flex-1 aria-pressed:bg-muted"
            onClick={() => { if (past !== history) { setItems(null); setHistory(past); } }}>
            {t(past ? "view.history" : "view.pending")}
          </Button>
        ))}
      </div>
      {error && <p role="alert" className="p-2 text-xs text-destructive">
        {t(items === null ? "error.load" : "view.reopenError")}
      </p>}
      {!error && items === null && (
        <p role="status" className="py-6 text-center text-xs text-muted-foreground">{t("list.loading")}</p>
      )}
      {!error && items?.length === 0 && (
        <EmptyState icon={history ? History : ListChecks} title={t(history ? "view.history" : "look.clear")}>
          {t(history ? "look.historyHint" : "look.clearHint")}
        </EmptyState>
      )}
      {groups.map(({ id, name, rows }) => rows.length > 0 && (
        <section key={id}>
          {!history && <h2 className="flex gap-2 px-1 pt-3 pb-1 text-xs font-medium">
            <span className="truncate" dir="auto">{name}</span>
            <span className="text-muted-foreground">{rows.length}</span>
          </h2>}
          {rows.map((item) => (
            <button key={item.id} type="button" disabled={saving}
              className="flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left hover:bg-muted focus-visible:outline-ring"
              onClick={() => void select(item)}>
              {!history && pins.has(item.id) && <Pin className="size-3 shrink-0" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body" dir="auto" title={item.title}>{item.title}</span>
                {history && <span className="block truncate text-micro text-muted-foreground">
                  {tabs.find((tab) => tab.id === item.tab_id)?.name ?? t("view.closed")}
                  {item.done_at != null && " · " + new Date(item.done_at).toLocaleDateString()}
                </span>}
              </span>
              {history ? <span className="flex items-center gap-1 text-xs">
                <RotateCcw className="size-3" />{t("view.reopen")}
              </span> : <ArrowRight className="size-3.5" />}
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

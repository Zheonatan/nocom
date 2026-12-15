import { useEffect, useState } from "react";
import { Bell, ChevronRight, Database, Info, Keyboard, Palette, SlidersHorizontal } from "lucide-react";
import { currentVersion, listTodos, type Tab, type Todo } from "@/lib/todos";
import { t } from "@/lib/i18n";

const pages = [
  ["general", SlidersHorizontal], ["appearance", Palette], ["shortcuts", Keyboard],
  ["notifications", Bell], ["data", Database], ["about", Info],
] as const;
export type SettingsPage = typeof pages[number][0];

export function SettingsMenu({ open }: { open: (page: SettingsPage) => void }) {
  const [version, setVersion] = useState("");
  useEffect(() => { void currentVersion().then(setVersion).catch(() => {}); }, []);
  return <nav aria-label={t("shortcut.open")} className="px-1">
    {pages.map(([key, Icon]) => (
      <button key={key} data-page={key} onClick={() => open(key)}
        className="flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-body font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <Icon className="size-4 text-muted-foreground" />
        {t(`prefs.${key}`)}
        <ChevronRight className="ms-auto size-3.5 text-muted-foreground" />
      </button>
    ))}
    <p className="mt-2 border-t py-3 text-center text-xs text-muted-foreground">NoCom {version}</p>
  </nav>;
}

export function Notifications({ tabs, open }: { tabs: Tab[]; open: (item: Todo) => void }) {
  const [items, setItems] = useState<Todo[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.all(tabs.map(tab => listTodos(tab.id))).then(lists => {
      if (live) setItems(lists.flat().filter(item => !item.done && (item.remind_at ?? 0) > Date.now())
        .sort((a, b) => a.remind_at! - b.remind_at!));
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [tabs]);
  return <section className="px-2 py-2">
    <p role="status" className="mb-2 text-xs text-muted-foreground">
      {t(failed ? "prefs.failure" : items ? "prefs.hint" : "list.loading")}
    </p>
    {items?.map(item => (
      <button key={item.id} onClick={() => open(item)} className="block w-full rounded-md p-2 text-left hover:bg-muted">
        <span dir="auto" className="block truncate text-body">{item.title}</span>
        <span className="text-xs text-muted-foreground">{tabs.find(tab => tab.id === item.tab_id)?.name} · {new Date(item.remind_at!).toLocaleString()}</span>
      </button>
    ))}
  </section>;
}

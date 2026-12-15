import { useCallback, useState } from "react";

type Drafts = { text: string; waiting: string[] };
const empty: Drafts = { text: "", waiting: [] };

/** O id capturado no envio continua sendo o destino da falha mesmo em outra aba. */
export function useDrafts(tabId: string | null) {
  const [tabs, setTabs] = useState(() => new Map<string, Drafts>());
  const current = tabId === null ? empty : tabs.get(tabId) ?? empty;

  const update = useCallback((change: (drafts: Drafts) => Drafts) => {
    if (tabId === null) return;
    setTabs((prev) => {
      const next = new Map(prev);
      const value = change(prev.get(tabId) ?? empty);
      if (!value.text && !value.waiting.length) next.delete(tabId);
      else next.set(tabId, value);
      return next;
    });
  }, [tabId]);

  const setDraft = useCallback((text: string) => {
    update((state) => ({ ...state, text }));
  }, [update]);

  function recover(text: string) {
    update((state) => state.text === ""
      ? { ...state, text }
      : { ...state, waiting: [...state.waiting, text] });
  }

  function cycle() {
    update(({ text, waiting }) => {
      const [first, ...rest] = waiting;
      if (first === undefined) return { text, waiting };
      if (text) rest.push(text);
      return { text: first, waiting: rest };
    });
  }

  return { draft: current.text, waiting: current.waiting.length, setDraft, recover, cycle };
}

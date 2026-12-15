import { useEffect, useRef } from "react";
import type { DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent } from "react";

export type Move = (from: string, to: string) => void;

export function useReorder(ids: string[], move: Move, horizontal = false, transfer?: Move) {
  const cancel = useRef<() => void>(() => {});
  useEffect(() => () => cancel.current(), []);

  function onDragStart(e: ReactDragEvent<HTMLElement>) {
    const source = e.target as HTMLElement;
    const id = source.dataset.sortId;
    if (!id || !ids.includes(id)) return;
    cancel.current();
    const root = e.currentTarget;
    const viewport = horizontal ? root : root.closest<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? root;
    const scroll = () => horizontal ? viewport.scrollLeft : viewport.scrollTop;
    const initial = scroll();
    // Medir antes da animação evita que uma linha deslocada mude o próprio alvo.
    const rows = Array.from(root.querySelectorAll<HTMLElement>("[data-sort-id]"))
      .filter(row => row.dataset.group === source.dataset.group)
      .map(row => {
        const box = row.getBoundingClientRect();
        return { row, start: horizontal ? box.left : box.top, size: horizontal ? box.width : box.height };
      });
    const from = rows.findIndex(entry => entry.row === source);
    if (from < 0) return;
    const gap = parseFloat(getComputedStyle(root)[horizontal ? "columnGap" : "rowGap"]) || 0;
    const origin = rows[from]!;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("application/x-nocom", "move");
    const box = source.getBoundingClientRect();
    e.dataTransfer.setDragImage(source, e.clientX - box.left, e.clientY - box.top);
    document.body.dataset.dragging = "";
    source.dataset.dragSource = "";
    let x = e.clientX, y = e.clientY, dest = from, frame = 0;
    let tab: HTMLElement | null = null;
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };

    function preview(next: number, target: HTMLElement | null) {
      if (tab !== target) {
        tab?.removeAttribute("data-transfer");
        tab = target;
        if (tab) tab.dataset.transfer = "";
      }
      if (dest === next) return;
      dest = next;
      const direction = Math.sign(dest - from);
      const end = rows[dest]!;
      rows.forEach(({ row }, index) => {
        let delta = 0;
        if (index === from) {
          delta = end.start - origin.start + (direction > 0 ? end.size - origin.size : 0);
        } else if ((index - from) * direction > 0 && (dest - index) * direction >= 0) {
          delta = -direction * (origin.size + gap);
        }
        row.style.translate = !delta ? "" : horizontal ? delta + "px" : "0 " + delta + "px";
      });
      if (direction) source.dataset.drop = horizontal ? "left" : "top";
      else delete source.dataset.drop;
    }

    function update() {
      const hit = document.elementFromPoint(x, y);
      const strip = hit?.closest<HTMLElement>(".tab-scroller");
      const target = transfer && hit?.closest<HTMLElement>("[data-tab-id][data-sort-id]");
      if (!hit || !root.contains(hit)) {
        preview(from, target && !target.querySelector("[aria-current=true]") ? target : null);
        return strip;
      }
      const pos = (horizontal ? x : y) + scroll() - initial;
      let next = from;
      if (pos >= rows[0]!.start - gap && pos <= rows[rows.length - 1]!.start + rows[rows.length - 1]!.size + gap) {
        for (let i = 0; i < rows.length; i++) {
          const middle = rows[i]!.start + rows[i]!.size / 2;
          if (i < from && pos <= middle + 1) { next = i; break; }
          if (i > from && pos >= middle - 1) next = i;
        }
      }
      preview(next, null);
      return viewport;
    }

    function tick() {
      const area = update();
      if (!area) return;
      const rect = area.getBoundingClientRect();
      const across = horizontal || area !== viewport;
      const low = across ? x - rect.left : y - rect.top;
      const high = across ? rect.right - x : rect.bottom - y;
      const speed = Math.max(0, 32 - Math.min(low, high)) * (low < high ? -0.32 : 0.32);
      if (!speed) return;
      area.scrollBy(across ? speed : 0, across ? 0 : speed);
      frame = requestAnimationFrame(tick);
    }

    function clear() {
      listeners.abort();
      cancelAnimationFrame(frame);
      preview(from, null);
      delete source.dataset.dragSource;
      delete document.body.dataset.dragging;
      cancel.current = () => {};
    }
    cancel.current = clear;
    document.addEventListener("dragover", event => {
      event.preventDefault();
      x = event.clientX;
      y = event.clientY;
      cancelAnimationFrame(frame);
      tick();
      if (event.dataTransfer) event.dataTransfer.dropEffect = tab || dest !== from ? "move" : "none";
    }, options);
    document.addEventListener("drop", event => {
      event.preventDefault();
      x = event.clientX;
      y = event.clientY;
      update();
      const tabId = tab?.dataset.tabId;
      const to = rows[dest]!.row.dataset.sortId;
      clear();
      if (tabId) transfer?.(id, tabId);
      else if (to && to !== id) {
        // A prévia já levou as linhas à posição final. Evitar um segundo FLIP.
        if (!horizontal) {
          root.dataset.previewed = "";
          requestAnimationFrame(() => { delete root.dataset.previewed; });
        }
        move(id, to);
      }
    }, options);
    document.addEventListener("dragleave", event => {
      if (!event.relatedTarget) {
        cancelAnimationFrame(frame);
        preview(from, null);
      }
    }, options);
    window.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        clear();
      }
    }, options);
    window.addEventListener("blur", clear, { signal: listeners.signal });
    window.addEventListener("dragend", clear, options);
  }

  return {
    onDragStart,
    onKeyDownCapture(e: ReactKeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const keys = horizontal ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
      const id = (e.target as HTMLElement).closest<HTMLElement>("[data-sort-id]")?.dataset.sortId;
      if (!id || !keys.includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const target = ids[ids.indexOf(id) + (e.key === keys[0] ? -1 : 1)];
      if (target) move(id, target);
      const focused = e.target as HTMLElement;
      requestAnimationFrame(() => focused.scrollIntoView({ block: "nearest", inline: "nearest" }));
    },
  };
}

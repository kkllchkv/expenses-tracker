import { useEffect, useRef, useState, type PointerEvent } from "react";

// A finger has to rest first: without it the page scrolls.
const HOLD_MS = 300;
const TURN_MS = 700;
const SCROLL_EDGE = 90;

export interface Drag<T> {
  item: T;
  from: string;
  // The month under the pointer.
  over: string | null;
  // Of the block on the screen.
  left: number;
  top: number;
  width: number;
}

interface Start<T> extends Drag<T> {
  x: number;
  y: number;
  touch: boolean;
  timer?: number;
}

const closestTo = (x: number, y: number, name: string) =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>(`[data-${name}]`)?.dataset[name];

// Dragging between elements with "data-month". Holding over "data-page" turns the page by its number.
export function useDrag<T>(onDrop: (item: T, from: string, to: string) => void, onTurn: (by: number) => void) {
  const [drag, setDrag] = useState<Drag<T> | null>(null);
  const handlers = useRef({ onDrop, onTurn });
  handlers.current = { onDrop, onTurn };
  // Ends the drag that is going on.
  const finish = useRef<() => void>(undefined);
  useEffect(() => () => finish.current?.(), []);

  const begin = (start: Start<T>) => {
    let live: Drag<T> | null = null;
    let [x, y] = [start.x, start.y];
    let turning = 0;
    let turnTimer = 0;
    let scrollTimer = 0;

    const update = () => {
      live = { ...start, left: start.left + x - start.x, top: start.top + y - start.y, over: closestTo(x, y, "month") ?? null };
      setDrag(live);
      const by = Number(closestTo(x, y, "page") ?? 0);
      if (by === turning) return;
      clearInterval(turnTimer);
      turning = by;
      if (by) turnTimer = window.setInterval(() => handlers.current.onTurn(by), TURN_MS);
    };
    const lift = () => {
      update();
      // On a narrow screen the months are under one another.
      scrollTimer = window.setInterval(() => {
        const by = y < SCROLL_EDGE ? -12 : y > window.innerHeight - SCROLL_EDGE - 30 ? 12 : 0;
        if (!by || turning) return;
        window.scrollBy(0, by);
        update();
      }, 16);
    };
    const move = (event: globalThis.PointerEvent) => {
      const far = Math.hypot(event.clientX - start.x, event.clientY - start.y) > (start.touch ? 10 : 5);
      if (!live && !far) return;
      if (!live && start.touch) return stop();
      [x, y] = [event.clientX, event.clientY];
      if (live) update();
      else lift();
    };
    const up = () => {
      const dropped = live;
      stop();
      if (!dropped) return;
      // The release is not a click on the name.
      const swallow = (event: Event) => event.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }));
      if (dropped.over) handlers.current.onDrop(dropped.item, dropped.from, dropped.over);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") stop();
    };
    const noScroll = (event: TouchEvent) => {
      if (live) event.preventDefault();
    };
    const noMenu = (event: Event) => {
      if (start.touch) event.preventDefault();
    };
    const holdTimer = start.touch ? window.setTimeout(lift, HOLD_MS) : 0;
    const stop = () => {
      clearTimeout(holdTimer);
      clearInterval(turnTimer);
      clearInterval(scrollTimer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", key);
      window.removeEventListener("touchmove", noScroll);
      window.removeEventListener("contextmenu", noMenu);
      finish.current = undefined;
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", key);
    window.addEventListener("touchmove", noScroll, { passive: false });
    window.addEventListener("contextmenu", noMenu);
    finish.current = stop;
  };

  const grab = (item: T, from: string) => (event: PointerEvent<HTMLElement>) => {
    // Buttons work as buttons, except for the name: it takes most of a block.
    if (event.button !== 0 || (event.target as Element).closest("button:not([data-grab])")) return;
    finish.current?.();
    const { left, top, width } = event.currentTarget.getBoundingClientRect();
    begin({ item, from, over: from, left, top, width, x: event.clientX, y: event.clientY, touch: event.pointerType === "touch" });
  };
  return { drag, grab };
}

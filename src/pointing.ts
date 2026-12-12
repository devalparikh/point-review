import { useEffect, useRef, useState } from "react";
import { describePoint, describeTarget, isPoint, type Mark } from "./target.js";

export type Pick = number | "new" | null;
type PickBox = { left: number; top: number; width: number; height: number };
type Hover = { node: Element; mark: Mark; box: PickBox };
export function usePointing(
  route: string | undefined,
  start: number,
  picking: Pick,
  onPick: (mark: Mark, pick: Exclude<Pick, null>, node: Element) => void,
) {
  const tracking = useRef(false);
  const hovered = useRef<Hover | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const navigation = useRef<{ route: string; atMs: number }[]>([]);
  function clear() {
    if (!hovered.current) return;
    hovered.current = null;
    setHover(null);
  }
  function currentPath() {
    return route ?? window.location.pathname;
  }
  function record() {
    const path = currentPath();
    const events = navigation.current;
    if (events.at(-1)?.route !== path)
      events.push({ route: path, atMs: events.length ? Math.round(performance.now() - start) : 0 });
    return path;
  }
  function active() {
    const target = hovered.current;
    if (!target || !target.node.isConnected || target.mark.route !== record()) return null;
    const fresh = isPoint(target.mark)
      ? describePoint(target.node, target.box.left, target.box.top)
      : describeTarget(target.node);
    return fresh && fresh.locator === target.mark.locator
      ? { ...target, mark: { ...target.mark, ...fresh } }
      : null;
  }
  const handlers = useRef({ record, onPick });
  useEffect(() => {
    handlers.current = { record, onPick };
  });
  useEffect(() => {
    function changed() {
      const path = handlers.current.record();
      if (hovered.current && hovered.current.mark.route !== path) clear();
    }
    function point(event: MouseEvent) {
      if (!tracking.current && !picking && event.type !== "click") return;
      const node = event.target;
      if (!(node instanceof Element) || node.closest("[data-point-review]")) return clear();
      if (
        event.type === "pointermove" &&
        node === hovered.current?.node &&
        !isPoint(hovered.current.mark)
      )
        return;
      const click = event.type === "click";
      if (click && !picking && !event.altKey) return;
      const target = describeTarget(node) ?? describePoint(node, event.clientX, event.clientY);
      if (!target) return clear();
      const mark = {
        ...target,
        route: handlers.current.record(),
        atMs: Math.round(performance.now() - start),
      };
      if (click) {
        event.preventDefault();
        event.stopPropagation();
        handlers.current.onPick(mark, event.altKey ? "new" : (picking ?? "new"), node);
        clear();
        return;
      }
      const box = isPoint(mark)
        ? { left: event.clientX, top: event.clientY, width: 0, height: 0 }
        : document.querySelector(target.locator)?.getBoundingClientRect();
      if (!box) return clear();
      const next = { node, mark, box };
      hovered.current = next;
      setHover(next);
    }
    const leave = (event: MouseEvent) => {
      if (!event.relatedTarget) clear();
    };
    const scroll = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest("[data-point-review]")))
        clear();
    };
    changed();
    const nav = (window as Window & { navigation?: EventTarget }).navigation;
    nav?.addEventListener("currententrychange", changed);
    window.addEventListener("popstate", changed);
    const timer = route === undefined && !nav ? window.setInterval(changed, 200) : undefined;
    document.addEventListener("pointerover", point, true);
    document.addEventListener("pointermove", point, true);
    document.addEventListener("pointerout", leave, true);
    document.addEventListener("click", point, true);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", clear);
    window.addEventListener("blur", clear);
    return () => {
      nav?.removeEventListener("currententrychange", changed);
      window.removeEventListener("popstate", changed);
      window.clearInterval(timer);
      document.removeEventListener("pointerover", point, true);
      document.removeEventListener("pointermove", point, true);
      document.removeEventListener("pointerout", leave, true);
      document.removeEventListener("click", point, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", clear);
      window.removeEventListener("blur", clear);
    };
  }, [route, start, picking]);
  function track(enabled: boolean) {
    tracking.current = enabled;
  }
  return { hover, active, navigation, record, track, clear };
}

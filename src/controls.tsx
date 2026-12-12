"use client";

import { useEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
const glyphs = {
  pin: "M12 21s7-7 7-12a7 7 0 1 0-14 0c0 5 7 12 7 12Zm0-9a3 3 0 1 1 0-6 3 3 0 1 1 0 6Z",
  pointer: "M4 3 20 14 12.5 15.2 9 22Z",
  grip: "M9 6h.01 M15 6h.01 M9 12h.01 M15 12h.01 M9 18h.01 M15 18h.01",
  back: "m15 5-7 7 7 7",
  next: "m9 5 7 7-7 7",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  close: "M6 6l12 12M6 18 18 6",
  collapse: "M5 12h14",
  expand: "m6 15 6-6 6 6",
  check: "m4 12 5 5 11-11",
  send: "M12 20V4m-7 7 7-7 7 7",
  copy: "M9 8h10q2 0 2 2v9q0 2-2 2H9q-2 0-2-2v-9q0-2 2-2ZM4 16q-1 0-1-2V5q0-2 2-2h9q2 0 2 2",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v3q0 2 2 2h12q2 0 2-2v-3",
  live: "M12 12h.01M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  plus: "M12 5v14M5 12h14",
  edit: "M14.5 5.5 18.5 9.5M4 20l4.5-.5L21 7l-4-4L4.5 15.5Z",
  micOff:
    "M3 3l18 18M9 4q1-2 3-2 3 0 3 3v5M9 9v3a3 3 0 0 0 5 2M5 10v2a7 7 0 0 0 12 5m2-4v-3M12 19v3",
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3",
  play: "M7 4.5 19 12 7 19.5Z",
  pause: "M9 6v12m6-12v12",
  bin: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5M12 8h.01",
  branch:
    "M6 3v12M3.5 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0M15.5 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0M18 9q0 7-10 8",
  keys: "M2 6h20v13H2ZM6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 15h8",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6",
  retry: "M4 10a8 8 0 1 1 2 8M4 4v6h6",
  stop: "M5 5h14v14H5z",
};
export type Glyph = keyof typeof glyphs;
export function Icon({ name }: { name: Glyph }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" || name === "grip" || name === "pause" ? 3.4 : 1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      width="17"
      height="17"
    >
      <path d={glyphs[name]} />
    </svg>
  );
}
export function Tool({
  name,
  label,
  ...props
}: { name: Glyph; label: string } & ComponentProps<"button">) {
  return (
    <button type="button" title={label} aria-label={label} {...props}>
      <Icon name={name} />
    </button>
  );
}
type Position = { left: number; top: number };
function fit(element: HTMLElement | null, pos: Position) {
  const rect = element?.getBoundingClientRect();
  if (!rect) return pos;
  return {
    left: Math.max(8, Math.min(window.innerWidth - rect.width - 8, pos.left)),
    top: Math.max(8, Math.min(window.innerHeight - rect.height - 8, pos.top)),
  };
}
export function usePosition(root: RefObject<HTMLElement | null>) {
  const [position, setPosition] = useState<Position>();
  const drag = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  const moved = !!position;
  useEffect(() => {
    if (!moved) return;
    const clamp = () =>
      setPosition((current) => {
        if (!current) return;
        const next = fit(root.current, current);
        return next.left === current.left && next.top === current.top ? current : next;
      });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(clamp);
    if (root.current) observer?.observe(root.current);
    window.addEventListener("resize", clamp);
    return () => {
      window.removeEventListener("resize", clamp);
      observer?.disconnect();
    };
  }, [moved, root]);
  const handle = (
    <Tool
      name="grip"
      label="Move panel"
      className="pr-grip"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const box = root.current!.getBoundingClientRect();
        drag.current = { x: e.clientX - box.left, y: e.clientY - box.top, id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d && d.id === e.pointerId)
          setPosition(fit(root.current, { left: e.clientX - d.x, top: e.clientY - d.y }));
      }}
      onLostPointerCapture={() => {
        drag.current = undefined;
      }}
      onKeyDown={(e) => {
        if (!e.key.startsWith("Arrow")) return;
        e.preventDefault();
        e.stopPropagation();
        const box = root.current!.getBoundingClientRect();
        const step = e.shiftKey ? 48 : 12;
        setPosition(
          fit(root.current, {
            left:
              box.left + (Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft")) * step,
            top: box.top + (Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")) * step,
          }),
        );
      }}
      onDoubleClick={() => setPosition(undefined)}
    />
  );
  return {
    position: position ? { ...position, bottom: "auto", right: "auto" } : undefined,
    handle,
  };
}

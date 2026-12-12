"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Tool } from "./controls.js";

// Keep the trigger and the draft still. Flip below the trigger when the panel is near the top.
export function Options({
  page,
  children,
  back,
}: {
  page: "options" | "mic" | "keys";
  children: ReactNode;
  back: () => void;
}) {
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = popup.current!;
    const trigger = element.previousElementSibling as HTMLButtonElement;
    const panel = trigger.closest(".pr-panel")!;
    function place() {
      const button = trigger.getBoundingClientRect();
      const box = panel.getBoundingClientRect();
      const above = box.top - 16,
        below = window.innerHeight - button.bottom - 16;
      const up = above >= element.scrollHeight || above >= below;
      element.style.maxHeight = Math.max(0, up ? above : below) + "px";
      element.style.left =
        Math.max(
          8,
          Math.min(box.right - element.offsetWidth, window.innerWidth - element.offsetWidth - 8),
        ) + "px";
      element.style.top = (up ? box.top - 8 - element.offsetHeight : button.bottom + 8) + "px";
    }
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(element);
    observer?.observe(panel);
    window.addEventListener("resize", place);
    panel.addEventListener("scroll", place);
    element.querySelector<HTMLButtonElement>("button:enabled")?.focus({ preventScroll: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
      panel.removeEventListener("scroll", place);
    };
  }, [page]);
  const title =
    page === "mic" ? "Mic settings" : page === "keys" ? "Keyboard shortcuts" : "Review options";
  return (
    <div ref={popup} role="group" aria-label={title} className="pr-popover" data-page={page}>
      {page !== "options" && (
        <div className="pr-setting-title">
          <Tool name="back" label="Back to options" onClick={back} />
          <strong>{title}</strong>
        </div>
      )}
      {children}
    </div>
  );
}

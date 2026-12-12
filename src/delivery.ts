import { useEffect, useRef, useState } from "react";
import { send, type Destination, type Receipt } from "./destination.js";
import { isPoint, liveTarget, type Mark } from "./target.js";

export type Note = {
  id: number;
  click: Mark;
  segment: { text: string; startMs: number; endMs: number };
  anchor?: WeakRef<Element>;
  needsTarget?: boolean;
  epoch?: number;
  due?: number;
};
export type Review = {
  version: 1;
  navigation: { route: string; atMs: number }[];
  notes: Pick<Note, "click" | "segment">[];
};
type Attempt = { requestId: string; review: Review; ids: number[] };
export function download(review: Review) {
  const blob = new Blob([JSON.stringify(review, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "point-review.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function sendDelay(mark: Mark) {
  return isPoint(mark) ? 6000 : 1800;
}

export function useDelivery(
  destination: Destination | null,
  draft: {
    path: () => string;
    targetChanged: (id: number) => void;
    notes: Note[];
    matches: Note[];
    snapshot: (batch: Note[]) => Review;
    sent: (ids: number[]) => void;
  },
  initialLive: boolean,
) {
  const [live, setLive] = useState(initialLive && !!destination);
  const [epoch, setEpoch] = useState(1);
  const [sending, setSending] = useState<number[]>([]);
  const [uncertain, setUncertain] = useState<Attempt>();
  const [receipt, setReceipt] = useState<Receipt & { ids: number[] }>();
  const inFlight = useRef(false);
  const { notes, snapshot, sent } = draft;
  const failed = receipt?.state === "failed" ? notes.filter((n) => receipt.ids.includes(n.id)) : [];
  const retry = !!uncertain || !!failed.length;
  const waiting = sending.length > 0;
  const locked = (id: number) => sending.includes(id) || !!uncertain?.ids.includes(id);
  const batch = failed.length ? failed : draft.matches;
  const ready =
    !!uncertain ||
    (batch.length > 0 && batch.every((n) => !n.needsTarget && n.segment.text.trim()));
  const activeEpoch = live ? epoch : undefined;
  function mode(on: boolean) {
    setEpoch((e) => e + 1);
    setLive(on);
  }
  function hold(hidden: boolean) {
    setEpoch((e) => e + 1);
    if (hidden) setLive(false);
  }
  // A definite rejection can be edited. Lost acknowledgments always reuse the exact original request.
  async function submit(items: Note[]) {
    if (inFlight.current || !destination || document.hidden) return;
    const createAttempt = () => {
      const review = snapshot(items);
      // Leave room for the request envelope under the local bridge's 64 KiB limit.
      const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
      let remaining = 60 * 1024 - bytes(review.navigation);
      const end = review.notes.findIndex((note) => (remaining -= bytes(note) + 1) < 0);
      if (end > 0) review.notes.length = end;
      if (end === 0) review.notes.length = 1;
      return {
        requestId: crypto.randomUUID(),
        review,
        ids: items.slice(0, review.notes.length).map((n) => n.id),
      };
    };
    const attempt = uncertain ?? createAttempt();
    inFlight.current = true;
    setSending(attempt.ids);
    setReceipt(undefined);
    try {
      const result = await send(destination, attempt.requestId, attempt.review);
      const partial =
        (result.state === "sent" || result.state === "queued") &&
        !uncertain &&
        items.length > attempt.ids.length;
      setReceipt({
        ...result,
        message: partial
          ? result.message + ". Send again for the remaining notes."
          : result.message,
        ids: attempt.ids,
      });
      setUncertain(result.state === "unknown" ? attempt : undefined);
      if (result.state === "queued" || result.state === "sent") sent(attempt.ids);
      else mode(false);
    } finally {
      inFlight.current = false;
      setSending([]);
    }
  }
  useEffect(() => {
    if (receipt?.state !== "sent" && receipt?.state !== "queued") return;
    const timer = window.setTimeout(() => setReceipt(undefined), 2200);
    return () => window.clearTimeout(timer);
  }, [receipt]);
  const message = waiting
    ? "Sending…"
    : receipt?.state === "failed"
      ? failed.length
        ? "Not sent. " + receipt.message
        : ""
      : receipt?.message;
  // The time is fixed at final transcription. Hover changes and interim text never postpone it.
  const next =
    live && !waiting && !retry
      ? notes.reduce<Note | undefined>((first, note) => {
          if (note.epoch !== epoch || !note.due || note.needsTarget) return first;
          return !first?.due || note.due < first.due ? note : first;
        }, undefined)
      : undefined;
  function sendLive(note: Note) {
    if (note !== next || document.hidden) return;
    const click = liveTarget(note.click, note.anchor, draft.path());
    if (!click) return draft.targetChanged(note.id);
    void submit([{ ...note, click }]);
  }
  const dispatch = useRef(sendLive);
  useEffect(() => {
    dispatch.current = sendLive;
  });
  useEffect(() => {
    if (!next?.due) return;
    const timer = window.setTimeout(
      () => dispatch.current(next),
      Math.max(0, next.due - performance.now()),
    );
    return () => window.clearTimeout(timer);
  }, [next]);
  return {
    live,
    mode,
    hold,
    activeEpoch,
    waiting,
    locked,
    retry,
    ready,
    message,
    sendBatch: () => submit(batch),
  };
}

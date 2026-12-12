"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { confident, describeTarget, type Mark } from "./target.js";
import { ThreadPicker, providerName, send, type Destination, type Receipt } from "./destination.js";
import { reviewStyles } from "./styles.js";
import { listen } from "./speech.js";

type Segment = { text: string; startMs: number; endMs: number };
type Note = {
  id: number;
  click: Mark;
  segment: Segment;
  dictated?: boolean;
  liveEpoch?: number;
  confirmed?: boolean;
  phase?: "listening" | "processing" | "failed";
};

export type Review = {
  version: 1;
  navigation: { route: string; atMs: number }[];
  notes: Pick<Note, "click" | "segment">[];
};

function download(review: Review) {
  const blob = new Blob([JSON.stringify(review, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "point-review.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function NoteEditor({
  note,
  update,
  change,
  remove,
  elapsed,
  liveEpoch,
  locked,
  canSpeak,
}: {
  note: Note;
  update: (patch: Partial<Note>) => void;
  change: () => void;
  remove: () => void;
  elapsed: () => number;
  liveEpoch?: number;
  locked: boolean;
  canSpeak: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (window.matchMedia?.("(pointer:fine)").matches)
      input.current?.focus({ preventScroll: true });
    return () => cancel.current?.();
  }, []);
  const { click, segment, phase } = note;
  const busy = phase === "listening" || phase === "processing";

  useEffect(() => {
    if (note.dictated && document.activeElement === document.body) {
      input.current?.focus({ preventScroll: true });
    }
  }, [note.dictated]);

  function speak() {
    const startMs = elapsed();
    let endMs: number | undefined;
    update({ phase: "listening" });
    try {
      // This closure belongs to one note, even if another mark or route arrives first.
      cancel.current = listen(
        () => {
          endMs = elapsed();
          update({ phase: "processing" });
        },
        (text) =>
          update(
            text
              ? {
                  phase: undefined,
                  dictated: true,
                  liveEpoch,
                  segment: { text, startMs, endMs: endMs ?? elapsed() },
                }
              : { phase: "failed" },
          ),
      );
      if (!cancel.current) update({ phase: "failed" });
    } catch {
      update({ phase: "failed" });
    }
  }

  return (
    <fieldset disabled={locked}>
      <div>
        <strong>{click.label}</strong>
        <button type="button" onClick={change} disabled={busy}>
          Retarget
        </button>
        <button type="button" onClick={remove} aria-label={`Remove ${click.label}`}>
          ×
        </button>
      </div>
      <small>
        {(click.atMs / 1000).toFixed(1)}s · {click.route} · {click.role}
      </small>
      <code>{click.locator}</code>
      {!confident(click) && !note.confirmed && (
        <div>
          <small>Positional target. Check match.</small>
          <button type="button" onClick={() => update({ confirmed: true })}>
            Confirm target
          </button>
        </div>
      )}
      <div>
        <input
          aria-label={`Feedback for ${click.label}`}
          ref={input}
          autoComplete="off"
          spellCheck={false}
          placeholder="Type a note…"
          disabled={busy}
          value={segment.text}
          onChange={(event) => {
            const now = elapsed();
            update({
              phase: undefined,
              liveEpoch: undefined,
              dictated: note.dictated && Boolean(event.target.value),
              segment: {
                text: event.target.value,
                startMs: segment.text ? segment.startMs : now,
                endMs: note.dictated ? segment.endMs : now,
              },
            });
          }}
        />
        {busy ? (
          <button type="button" onClick={() => cancel.current?.()}>
            {phase === "listening" ? "Stop mic" : "Cancel"}
          </button>
        ) : (
          !segment.text && (
            <button type="button" disabled={!canSpeak} onClick={speak}>
              Speak
            </button>
          )
        )}
      </div>
      {phase && (
        <small role="status">
          {phase === "failed"
            ? "No local transcript. Type here or retry with on-device English enabled."
            : phase === "listening"
              ? "Listening on device · 20s max"
              : "Transcribing…"}
        </small>
      )}
    </fieldset>
  );
}

export type PointReviewProps = {
  pathname?: string;
  harnesses?: boolean;
  onSubmit?: (review: Review) => void;
};

function recordRoute(
  events: Review["navigation"],
  start: number,
  route = window.location.pathname,
) {
  if (events.at(-1)?.route !== route) {
    events.push({ route, atMs: events.length ? Math.round(performance.now() - start) : 0 });
  }
  return route;
}

function Session({
  route,
  destination,
  onSubmit = download,
  close,
}: {
  route?: string;
  destination: Destination | null;
  onSubmit?: PointReviewProps["onSubmit"];
  close: () => void;
}) {
  const [start] = useState(() => performance.now());
  const elapsed = () => Math.round(performance.now() - start);
  const navigation = useRef<Review["navigation"]>([]);
  const nextId = useRef(1);
  const [notes, setNotes] = useState<Note[]>([]);
  const [picking, setPicking] = useState<number | "new" | null>("new");
  const [hint, setHint] = useState("");
  const panel = useRef<HTMLFormElement>(null);
  const [highlight, setHighlight] = useState<DOMRect>();
  const [live, setLive] = useState(false);
  const [epoch, setEpoch] = useState(1);
  const [receipt, setReceipt] = useState<Receipt & { ids: number[] }>();
  const [sending, setSending] = useState<number[]>([]);
  const inFlight = useRef(false);
  const [uncertain, setUncertain] = useState<{
    requestId: string;
    review: Review;
    ids: number[];
  }>();
  const [copied, setCopied] = useState<{ notes: Note[]; message: string }>();
  function changeMode(enabled: boolean) {
    setEpoch((previous) => previous + 1);
    setLive(enabled);
  }

  useEffect(() => {
    const events = navigation.current;
    recordRoute(events, start, route);
    if (route !== undefined) return;
    const changed = () => {
      recordRoute(events, start);
    };
    // Observe client-side routing without patching the host's history methods.
    const navigationApi = (window as Window & { navigation?: EventTarget }).navigation;
    if (navigationApi) {
      navigationApi.addEventListener("currententrychange", changed);
      return () => navigationApi.removeEventListener("currententrychange", changed);
    }
    window.addEventListener("popstate", changed);
    const timer = window.setInterval(changed, 200);
    return () => {
      window.removeEventListener("popstate", changed);
      window.clearInterval(timer);
    };
  }, [route, start]);

  useEffect(() => {
    if (picking === null) return;
    function clearHover() {
      setHighlight(undefined);
      setHint("");
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      clearHover();
      setPicking(null);
    }
    function point(event: MouseEvent) {
      const node = event.target;
      if (!(node instanceof Element) || panel.current?.contains(node)) return clearHover();
      const target = describeTarget(node);
      if (event.type === "pointerover") {
        setHighlight(
          target ? document.querySelector(target.locator)?.getBoundingClientRect() : undefined,
        );
        setHint(target ? `${target.role} · ${target.label}` : "");
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (!target) {
        setHint("Choose a heading, link or button");
        return;
      }
      const current = recordRoute(navigation.current, start, route);
      const atMs = Math.round(performance.now() - start);
      const click = { ...target, route: current, atMs };
      if (picking === "new") {
        const id = nextId.current++;
        const segment = { text: "", startMs: atMs, endMs: atMs };
        setNotes((current) => [...current, { id, click, segment }]);
      } else {
        setNotes((current) =>
          current.map((note) =>
            note.id === picking ? { ...note, click, confirmed: false, liveEpoch: undefined } : note,
          ),
        );
      }
      clearHover();
      setPicking(null);
    }
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", clearHover, true);
    window.addEventListener("resize", clearHover);
    document.addEventListener("pointerover", point, true);
    document.addEventListener("click", point, true);
    return () => {
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", clearHover, true);
      window.removeEventListener("resize", clearHover);
      document.removeEventListener("pointerover", point, true);
      document.removeEventListener("click", point, true);
    };
  }, [picking, route, start]);

  // Scroll the draft, never the underlying preview, when adding another mark.
  useEffect(() => {
    if (!picking && notes.length && panel.current)
      panel.current.scrollTop = panel.current.scrollHeight;
  }, [notes.length, picking]);

  function snapshot(batch: Note[]): Review {
    return {
      version: 1,
      navigation: navigation.current.slice(),
      notes: batch.map(({ click, segment }) => ({ click, segment })),
    };
  }
  const bound = (note: Note) => note.confirmed || confident(note.click);
  // Live can submit only part of the draft. Keep Retry scoped to those notes,
  // including edits made after a definite failure.
  const failed = receipt?.state === "failed" ? notes.filter((n) => receipt.ids.includes(n.id)) : [];
  const retry = failed.length > 0 || !!uncertain;
  const batch = failed.length ? failed : notes;
  const ready =
    !picking &&
    batch.length > 0 &&
    batch.every((note) => note.segment.text.trim() && (!destination || bound(note)));
  const canSpeak = !notes.some((note) => note.phase === "listening");
  const waiting = sending.length > 0;
  let status = receipt?.message;
  if (receipt?.state === "failed") status = failed.length ? "Not sent. " + receipt.message : "";
  if (waiting) status = "Sending…";

  async function submit(batch: Note[]) {
    if (inFlight.current) return;
    if (!destination) {
      onSubmit(snapshot(batch));
      close();
      return;
    }
    const attempt = uncertain ?? {
      requestId: crypto.randomUUID(),
      review: snapshot(batch),
      ids: batch.map((n) => n.id),
    };
    inFlight.current = true;
    setSending(attempt.ids);
    setReceipt(undefined);
    try {
      const result = await send(destination, attempt.requestId, attempt.review);
      setReceipt({ ...result, ids: attempt.ids });
      setUncertain(result.state === "unknown" ? attempt : undefined);
      if (result.state === "queued" || result.state === "sent") {
        setNotes((current) => current.filter((n) => !attempt.ids.includes(n.id)));
      } else {
        changeMode(false);
      }
    } finally {
      inFlight.current = false;
      setSending([]);
    }
  }

  // A final result may already be waiting for the Live batching timer when
  // the tab is hidden. Keep it as a draft until the reviewer returns.
  useEffect(() => {
    if (!live) return;
    const pause = () => changeMode(false);
    const visibility = () => {
      if (document.hidden) pause();
    };
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [live]);

  // The epoch is captured when Speak starts. Pausing and restarting cannot reactivate
  // earlier drafts or late callbacks. Typed input is finalized only by Enter.
  useEffect(() => {
    if (!destination || !live || waiting || picking !== null || retry) return;
    const finalized = notes.filter(
      (n) => n.liveEpoch === epoch && n.dictated && n.segment.text.trim() && confident(n.click),
    );
    if (!finalized.length) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden) void submit(finalized);
    }, 250);
    return () => window.clearTimeout(timer);
  });

  return (
    <form
      ref={panel}
      aria-label="Point review"
      data-picking={picking !== null && canSpeak}
      onSubmit={(event) => {
        event.preventDefault();
        if ((ready || uncertain) && !waiting) void submit(batch);
      }}
    >
      {picking && highlight && (
        <span
          data-review-highlight=""
          aria-hidden="true"
          style={{
            left: highlight.left,
            top: highlight.top,
            width: highlight.width,
            height: highlight.height,
          }}
        />
      )}
      <section>
        <div>
          <strong>
            {destination ? "Review" : "Local draft"} · {notes.length}
          </strong>
          <button
            type="button"
            disabled={!!uncertain}
            onClick={() => {
              setHint("");
              setPicking(picking ? null : "new");
            }}
          >
            {picking ? "Cancel pick" : "Mark"}
          </button>
          <button type="button" onClick={close} disabled={waiting}>
            {notes.length ? "Discard" : "Close"}
          </button>
        </div>
        {destination && (
          <>
            <strong title={destination.id}>
              {providerName(destination)} · {destination.title}
            </strong>
            <small>
              Local bridge · {destination.project} · {destination.id.slice(-8)}
            </small>
            {destination.provider === "claude" && (
              <small>Uses your Claude plan. Keep this session closed while sending.</small>
            )}
            <div>
              <button
                type="button"
                aria-pressed={live}
                disabled={retry}
                onClick={() => changeMode(!live)}
              >
                {live ? "Pause live" : "Go live"}
              </button>
              <small>
                {live
                  ? "Final speech sends automatically. Type + Enter to send."
                  : "Enter sends. Live sends final speech."}
              </small>
            </div>
          </>
        )}
        {status && <small role="status">{status}</small>}
        {failed.length > 0 && failed.length < notes.length && (
          <small>
            Retry sends only the {failed.length} failed {failed.length === 1 ? "note" : "notes"}.
          </small>
        )}
        {picking && <small role="status">{hint || "Click an element · Esc cancels"}</small>}
      </section>
      {notes.map((note) => (
        <NoteEditor
          key={note.id}
          note={note}
          elapsed={elapsed}
          canSpeak={canSpeak}
          locked={sending.includes(note.id) || !!uncertain?.ids.includes(note.id)}
          liveEpoch={live && confident(note.click) ? epoch : undefined}
          change={() => {
            setHint("");
            setPicking(note.id);
          }}
          remove={() => {
            if (picking === note.id) setPicking(null);
            setNotes((current) => current.filter((item) => item.id !== note.id));
          }}
          update={(patch) =>
            setNotes((current) =>
              current.map((item) => (item.id === note.id ? { ...item, ...patch } : item)),
            )
          }
        />
      ))}
      {notes.length > 0 && (
        <div>
          <button
            type="submit"
            data-primary={!!destination}
            disabled={(!ready && !uncertain) || waiting}
          >
            {destination ? (retry ? "Retry" : "Send ↵") : "Export JSON ↵"}
          </button>
          <button
            type="button"
            data-primary={!destination}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(JSON.stringify(snapshot(notes), null, 2));
                setCopied({ notes, message: "Copied" });
              } catch {
                setCopied({
                  notes,
                  message: destination
                    ? "Clipboard blocked. Choose Save."
                    : "Clipboard blocked. Choose Export JSON.",
                });
              }
            }}
          >
            Copy JSON
          </button>
          {destination && (
            <button type="button" onClick={() => download(snapshot(notes))}>
              Save
            </button>
          )}
        </div>
      )}
      {copied?.notes === notes && <small role="status">{copied.message}</small>}
    </form>
  );
}

function isLocalDev() {
  try {
    return (
      (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
      window.top === window.self &&
      ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
    );
  } catch {
    // A browser without build-time environment substitution stays disabled.
    return false;
  }
}
const subscribe = () => () => {};
const serverSnapshot = () => false;

export function PointReview({ pathname, onSubmit, harnesses = false }: PointReviewProps) {
  const enabled = useSyncExternalStore(subscribe, isLocalDev, serverSnapshot);
  const [destination, setDestination] = useState<Destination | null | "picker">();
  function close() {
    setDestination(undefined);
  }
  if (!enabled) return null;
  return (
    <aside data-point-review="">
      <style>{reviewStyles}</style>
      {destination === undefined ? (
        <button type="button" onClick={() => setDestination(harnesses ? "picker" : null)}>
          Start review
        </button>
      ) : destination === "picker" ? (
        <ThreadPicker choose={setDestination} close={close} />
      ) : (
        <Session
          route={pathname?.split(/[?#]/, 1)[0]}
          onSubmit={onSubmit}
          destination={destination}
          close={close}
        />
      )}
    </aside>
  );
}

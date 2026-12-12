"use client";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { isPoint } from "./target.js";
import { Icon } from "./controls.js";
import { sendDelay, type Note } from "./delivery.js";

// Only Escape requests a focus transfer. Speech, delivery and pointer updates must
// never steal focus from the page or move the caret in an existing draft.
export function useQueueFocus(panel: RefObject<HTMLElement | null>) {
  const [request, setRequest] = useState<{ index: number }>();
  useLayoutEffect(() => {
    if (!request || !panel.current) return;
    // Removing a row moves the next one into its slot. At the end, walk back
    // to the nearest editable row, skipping notes already in transit.
    const rows = Array.from(panel.current.querySelectorAll(".pr-note"));
    const order = [...rows.slice(request.index), ...rows.slice(0, request.index).reverse()];
    for (const row of order) {
      const field = row.querySelector<HTMLElement>(":scope > :is(textarea,.pr-text):enabled");
      if (!field) continue;
      field.focus({ preventScroll: true });
      row.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "instant" });
      break;
    }
  }, [panel, request]);
  return (index = 0) => setRequest({ index });
}

function SendProgress({ due, duration }: { due: number; duration: number }) {
  const progress = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    // Opening the queue partway through a send must not restart its countdown.
    progress.current!.style.animationDelay = Math.min(0, due - performance.now() - duration) + "ms";
  }, [due, duration]);
  return (
    <span
      className="pr-buffer"
      role="img"
      aria-label="Time left before automatic send"
      title="Sending automatically"
    >
      <span ref={progress} style={{ animationDuration: duration + "ms" }} />
    </span>
  );
}

type Actions = {
  update: (id: number, patch: Partial<Note>) => void;
  remove: (id: number) => void;
  retain: (id: number) => void;
  retarget: (id: number) => void;
  locked: (id: number) => boolean;
  epoch?: number;
  escapeId?: number;
  advance: (index?: number) => void;
  elapsed: () => number;
};
function Row({
  note,
  index,
  actions,
  focus,
}: {
  note: Note;
  index: number;
  actions: Actions;
  focus: (id?: number) => void;
}) {
  const { id, click, segment } = note;
  const [details, setDetails] = useState(false);
  const [editing, setEditing] = useState(!segment.text);
  const original = useRef("");
  const locked = actions.locked(id);
  const pending = !!note.due && note.epoch !== undefined && note.epoch === actions.epoch && !locked;
  const pinned = pending && isPoint(click);
  const canEscape = !locked && id === actions.escapeId && !details;
  const showEscape = pinned && canEscape;
  const label = click.label;
  const meta = click.route + " · " + click.role + " · " + click.locator;
  function edit() {
    if (locked) return;
    original.current = segment.text;
    actions.retain(id);
    setEditing(true);
  }
  return (
    <li
      className="pr-note"
      data-pending={pending}
      onFocus={() => focus(id)}
      onBlur={() => focus()}
      onKeyDown={(event) => {
        if (
          event.key !== "Escape" ||
          event.defaultPrevented ||
          event.repeat ||
          event.nativeEvent.isComposing ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.shiftKey ||
          document.hidden
        )
          return;
        // Consume Escape here even for a locked row. The session fallback would
        // otherwise discard an unrelated draft at the top of the queue.
        event.preventDefault();
        event.stopPropagation();
        if (details) setDetails(false);
        else if (!locked) actions.remove(id);
        else return;
        actions.advance(index);
      }}
    >
      <div className="pr-row">
        <button
          type="button"
          className="pr-label"
          title={meta}
          aria-expanded={details}
          aria-label={"Details for " + label}
          onClick={() => {
            actions.retain(id);
            setDetails(!details);
          }}
        >
          <Icon name={isPoint(click) ? "pin" : "pointer"} />
          <b>{label}</b>
          <Icon name="info" />
        </button>
        {pinned && note.due ? (
          <SendProgress key={note.due} due={note.due} duration={sendDelay(click)} />
        ) : pending ? (
          <span className="pr-soon">Sending soon</span>
        ) : null}
        <button
          type="button"
          className="pr-remove"
          aria-label={"Remove " + label}
          aria-keyshortcuts={canEscape ? "Escape" : undefined}
          data-shortcut={canEscape && !showEscape ? "Esc" : undefined}
          title={showEscape ? "Cancel auto-send (Esc)" : "Remove " + label}
          onClick={() => actions.remove(id)}
          disabled={locked}
        >
          {showEscape && <kbd>Esc</kbd>}
          <Icon name="close" />
        </button>
      </div>
      {details && (
        <div className="pr-detail">
          <div>
            {click.route} · {click.role}
          </div>
          <code>{click.locator}</code>
          <button type="button" disabled={locked} onClick={() => actions.retarget(id)}>
            <Icon name="pointer" />
            Change target
          </button>
        </div>
      )}
      {editing && !locked ? (
        <textarea
          autoFocus
          rows={2}
          aria-label={"Feedback for " + label}
          autoComplete="off"
          placeholder="Write a note…"
          value={segment.text}
          onChange={(e) => {
            const now = actions.elapsed();
            actions.update(id, {
              segment: {
                startMs: segment.text ? segment.startMs : now,
                endMs: now,
                text: e.currentTarget.value,
              },
            });
          }}
          onBlur={() => {
            if (segment.text.trim()) setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
              e.preventDefault();
              e.stopPropagation();
              if (e.key === "Escape") {
                actions.advance(index);
                if (!original.current) actions.remove(id);
                else {
                  actions.update(id, { segment: { ...segment, text: original.current } });
                  setEditing(false);
                }
              } else if (segment.text.trim()) setEditing(false);
            }
          }}
        />
      ) : (
        <button
          type="button"
          disabled={locked}
          className="pr-text"
          aria-label={"Edit note for " + label}
          onClick={edit}
        >
          {segment.text}
        </button>
      )}
      {note.needsTarget && (
        <button type="button" className="pr-pick-again" onClick={() => actions.retarget(id)}>
          <Icon name="pointer" />
          Target changed · Pick again
        </button>
      )}
    </li>
  );
}
export function Queue({
  notes,
  actions,
  query,
  filter,
}: {
  notes: Note[];
  actions: Actions;
  query: string;
  filter: (query: string) => void;
}) {
  const [limit, setLimit] = useState(30);
  const [focused, setFocused] = useState<number>();
  const rows = notes.slice(-limit).reverse();
  const escapeId = rows.some((note) => note.id === focused) ? focused : actions.escapeId;
  return (
    <>
      {(notes.length > 6 || query) && (
        <label className="pr-search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Search notes"
            placeholder="Find a note or page"
            onKeyDown={(e) => {
              if (e.key !== "Escape" || e.nativeEvent.isComposing || e.repeat) return;
              e.preventDefault();
              e.stopPropagation();
              filter("");
              e.currentTarget.blur();
              actions.advance();
            }}
            value={query}
            onChange={(e) => {
              filter(e.currentTarget.value);
              setLimit(30);
            }}
          />
        </label>
      )}
      <ol className="pr-queue" aria-label="Review notes">
        {rows.map((note, index) => (
          <Row
            key={note.id}
            note={note}
            index={index}
            actions={{ ...actions, escapeId }}
            focus={setFocused}
          />
        ))}
        {notes.length > limit && (
          <li>
            <button type="button" className="pr-wide" onClick={() => setLimit((n) => n + 30)}>
              Show older notes
            </button>
          </li>
        )}
        {!notes.length && <li className="pr-empty">No matches</li>}
      </ol>
    </>
  );
}

"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { providerName, type Destination } from "./destination.js";
import { anchorFor, isPoint } from "./target.js";
import { usePosition, Icon, Tool } from "./controls.js";
import { useDelivery, sendDelay, download, type Note, type Review } from "./delivery.js";
import { usePointing, type Pick } from "./pointing.js";
import type { MacInput } from "./local-mic.js";
import { useDictation } from "./dictation.js";
import { Options } from "./options.js";
import { MicSettings } from "./mic-settings.js";
import { Queue, useQueueFocus } from "./queue.js";

type Menu = "options" | "mic" | "keys" | "discard" | null;
// Browsers report the Option key as altKey. Only the names on the keycaps differ.
function shortcutLabels() {
  const browser = window.navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = browser.userAgentData?.platform || browser.platform || browser.userAgent;
  const apple = /\b(?:Mac|iPhone|iPad|iPod|iOS)/i.test(platform);
  const modifier = apple ? "⌥ Option" : "Alt";
  const shift = apple ? "⇧ Shift" : "Shift";
  const enter = apple ? "Return" : "Enter";
  const chord = (letter: string) => ({
    keys: [modifier, shift, letter],
    button: {
      "data-shortcut": (apple ? "⌥⇧" : "Alt⇧") + letter,
      "aria-keyshortcuts": "Alt+Shift+" + letter,
    },
  });
  return {
    apple,
    microphone: chord("M"),
    type: [modifier, "Click"],
    pick: chord("N"),
    collapse: chord("P"),
    finish: [enter],
    send: [apple ? "⌘" : "Ctrl", enter],
    newline: [shift, enter],
  };
}

// A deliberate hold reveals the keys. A quick Option-click or paste should not flash them.
function useShortcutHints(apple: boolean) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const primary = apple ? "Meta" : "Control";
    let timer: number | undefined;
    function clear() {
      window.clearTimeout(timer);
      timer = undefined;
      setShown(false);
    }
    function down(event: KeyboardEvent) {
      if (event.key !== "Alt" && event.key !== primary) return;
      if (event.repeat || event.isComposing || document.hidden || timer !== undefined) return;
      timer = window.setTimeout(() => setShown(true), 140);
    }
    function up(event: KeyboardEvent) {
      if (!event.altKey && !(apple ? event.metaKey : event.ctrlKey)) clear();
    }
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", clear);
    window.addEventListener("pagehide", clear);
    document.addEventListener("visibilitychange", clear);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", clear);
      window.removeEventListener("pagehide", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, [apple]);
  return shown;
}

function Waveform({ level }: { level?: number }) {
  return (
    <span aria-hidden="true" className="pr-wave" data-meter={level !== undefined}>
      {[6, 14, 9, 17, 7].map((h) => (
        <i key={h} style={{ height: level === undefined ? h : 3 + h * level }} />
      ))}
    </span>
  );
}

function Microphone({
  manual,
  level,
  connecting,
  paused,
  active,
  toggle,
  shortcut,
}: {
  level?: number;
  manual: boolean;
  connecting: boolean;
  paused: boolean;
  active: boolean;
  toggle: () => void;
  shortcut: ReturnType<typeof shortcutLabels>["microphone"];
}) {
  const label = manual
    ? "Open mic settings"
    : connecting
      ? "Cancel microphone startup"
      : active
        ? "Pause review"
        : "Resume review";
  return (
    <button
      type="button"
      aria-label={label}
      title={label + " (" + shortcut.keys.join(" + ") + ")"}
      {...shortcut.button}
      className="pr-mic"
      data-active={active}
      data-paused={paused}
      onClick={toggle}
    >
      {active ? (
        <>
          <Waveform level={level} />
          <Icon name="pause" />
        </>
      ) : (
        <Icon name={paused ? "play" : "micOff"} />
      )}
    </button>
  );
}
function Shortcuts({ keys }: { keys: ReturnType<typeof shortcutLabels> }) {
  const rows: [string, string[]][] = [
    ["Pause or resume review", keys.microphone.keys],
    ["Type a note", keys.type],
    ["Pick a target", keys.pick.keys],
    ["Collapse or expand", keys.collapse.keys],
    ["Finish editing", keys.finish],
    ["New line", keys.newline],
    ["Send to thread", keys.send],
    ["Move panel", ["Grip", "Arrows"]],
    ["Cancel or remove a note", ["Esc"]],
  ];
  return (
    <div className="pr-shortcuts">
      {rows.map(([label, combo]) => (
        <div key={label}>
          {label}
          <span>
            {combo.map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}
type Props = {
  macInput?: MacInput;
  speechInstance?: string;
  route?: string;
  destination: Destination | null;
  initialLive: boolean;
  onSubmit?: (review: Review) => void;
  close: () => void;
};
export function Session({
  macInput,
  speechInstance,
  route,
  destination,
  initialLive,
  onSubmit = download,
  close,
}: Props) {
  const [keys] = useState(shortcutLabels);
  const showKeys = useShortcutHints(keys.apple);
  const [start] = useState(() => performance.now());
  const elapsed = () => Math.round(performance.now() - start);
  const nextId = useRef(1);
  const [notes, setNotes] = useState<Note[]>([]);
  const [picking, setPicking] = useState<Pick>(null);
  const [mini, setMini] = useState(false);
  const [overPanel, setOverPanel] = useState(false);
  const [menu, setMenu] = useState<Menu>(null);
  const [toast, setToast] = useState("");
  // Freeze the matching IDs while editing. Changing the text must not unmount the editor.
  const [search, setSearch] = useState<{ query: string; ids: Set<number> }>();
  const matches = search ? notes.filter((n) => search.ids.has(n.id)) : notes;
  function filter(query: string) {
    const key = query.toLowerCase();
    const ids = notes
      .filter(({ click, segment }) =>
        [click.label, click.route, segment.text].some((text) => text.toLowerCase().includes(key)),
      )
      .map((n) => n.id);
    setSearch(query ? { query, ids: new Set(ids) } : undefined);
  }
  const panel = useRef<HTMLDivElement>(null);
  const { position, handle } = usePosition(panel);
  const advance = useQueueFocus(panel);
  function update(id: number, patch: Partial<Note>) {
    setNotes((current) =>
      current.map((n) =>
        n.id === id ? { ...n, ...patch, epoch: undefined, due: undefined, anchor: undefined } : n,
      ),
    );
  }
  function expand() {
    setMini(false);
    setMenu(null);
  }
  const pointer = usePointing(route, start, picking, (click, pick, node) => {
    setSearch(undefined);
    if (pick === "new") {
      const note = {
        id: nextId.current++,
        click,
        segment: { startMs: click.atMs, endMs: click.atMs, text: "" },
      };
      setNotes((current) => [...current, note]);
    } else {
      const anchor = anchorFor(click, node);
      const due = performance.now() + sendDelay(click);
      setNotes((current) =>
        current.map((note) => {
          if (note.id !== pick) return note;
          // Keep the original Live session. Pausing or switching modes invalidates its epoch.
          const resume = note.needsTarget && note.epoch !== undefined;
          return {
            ...note,
            click,
            needsTarget: false,
            anchor: resume ? anchor : undefined,
            epoch: resume ? note.epoch : undefined,
            due: resume ? due : undefined,
          };
        }),
      );
    }
    setPicking(null);
    expand();
  });
  function snapshot(batch: Note[]): Review {
    pointer.record();
    return {
      version: 1,
      navigation: pointer.navigation.current.slice(),
      notes: batch.map(({ click, segment }) => ({ click, segment })),
    };
  }
  function remove(ids: number[]) {
    if (notes.every((n) => ids.includes(n.id))) setSearch(undefined);
    setNotes((current) => current.filter((n) => !ids.includes(n.id)));
    setPicking((current) =>
      typeof current === "number" && ids.includes(current) ? null : current,
    );
  }
  function targetChanged(id: number) {
    setSearch(undefined);
    setMini(false);
    setNotes((current) =>
      current.map((n) =>
        n.id === id ? { ...n, needsTarget: true, anchor: undefined, due: undefined } : n,
      ),
    );
  }
  const delivery = useDelivery(
    destination,
    { notes, matches, snapshot, sent: remove, path: pointer.record, targetChanged },
    initialLive,
  );
  const mic = useDictation(
    {
      target: () => (picking || menu ? null : pointer.active()),
      hold(hidden) {
        pointer.clear();
        delivery.hold(hidden);
      },
      elapsed,
      epoch: delivery.activeEpoch,
      add({ mark, anchor, startMs, endMs, epoch }, text) {
        const auto = epoch !== undefined && epoch === delivery.activeEpoch;
        const note: Note = {
          click: mark,
          anchor: auto ? anchor : undefined,
          id: nextId.current++,
          segment: { text, startMs, endMs: endMs ?? elapsed() },
          epoch: auto ? epoch : undefined,
          due: auto ? performance.now() + sendDelay(mark) : undefined,
        };
        setNotes((current) => [...current, note]);
        setToast("");
      },
    },
    speechInstance,
    macInput,
  );
  const active = mic.voice === "on" && !!mic.engine;
  useEffect(() => {
    pointer.track(active);
  }, [pointer, active]);
  const manual = mic.preference === "manual" && !mic.mac;
  const level = mic.engine === "t3" || mic.engine === "mac" ? mic.level : undefined;
  const offerMac = mic.openMac && !mic.mac && mic.voice === "unavailable" && !manual;
  function toggleMic() {
    if (offerMac || manual) {
      expand();
      setMenu("mic");
    } else {
      if (active) setPicking(null);
      mic.toggle();
    }
  }
  const counts = notes.length;
  const ready = matches.length > 0 && matches.every((n) => n.segment.text.trim());
  const canSend = delivery.ready && !delivery.waiting && !picking;
  function sendNotes() {
    if (!destination || !canSend) return;
    setSearch(undefined);
    void delivery.sendBatch();
  }
  const sendLabel = delivery.retry
    ? "Retry delivery"
    : search
      ? "Send matching notes"
      : "Send notes";
  const speaking = mic.speaking?.mark;
  // Keep a pin at speech onset even when the pointer drifts across an empty region.
  const hovered =
    speaking && isPoint(speaking) && pointer.hover?.mark.route === speaking.route
      ? mic.speaking
      : pointer.hover;
  const target = speaking ?? hovered?.mark;
  function microphoneHint() {
    if (picking) return "Click an element";
    if (manual) return keys.apple ? "⌥ Click to dictate or type" : "Alt-click to type";
    if (mic.voice === "unavailable") {
      switch (mic.failure) {
        case "not-allowed":
        case "service-not-allowed":
          return "Mic blocked";
        case "mac-denied":
          return "Allow mic in System Settings";
        case "no-input":
          return "No mic input";
        case "busy":
          return "Mic already in use";
        case "transcription":
          return "Transcription failed";
        case "launch":
          return "Couldn’t open Mac helper";
        case "idle":
          return "Paused after inactivity";
      }
      if (mic.mac) return "Mac helper stopped";
      return keys.apple ? "⌥ Click to dictate or type" : "Mic unavailable";
    }
    if (mic.voice === "paused") return "Paused";
    if (!mic.engine) return mic.mac ? "Check your Mac…" : "Connecting mic…";
    if (mic.transcribing && !mic.speaking) return "Transcribing…";
    return target?.label ?? (overPanel ? undefined : "Point and speak");
  }
  const hint = microphoneHint();
  function lastDraft() {
    for (let i = matches.length - 1; i >= 0; i--) {
      if (!delivery.locked(matches[i].id)) return matches[i];
    }
  }
  const latest = lastDraft();
  function cancel() {
    if (menu) {
      if (menu === "keys" || menu === "mic") setMenu("options");
      else {
        setMenu(null);
        panel.current?.querySelector<HTMLButtonElement>(".pr-more")?.focus({ preventScroll: true });
      }
      return true;
    }
    if (picking) setPicking(null);
    else if (search) filter("");
    else if (!mic.cancelSpeech()) {
      if (!latest) return false;
      remove([latest.id]);
    }
    advance();
    return true;
  }
  function write() {
    expand();
    setPicking(picking ? null : "new");
  }
  function end() {
    if (!counts) {
      close();
      return;
    }
    mic.pause();
    setMenu("discard");
  }
  function exportNotes() {
    if (!ready) return;
    if (destination) download(snapshot(matches));
    else {
      onSubmit(snapshot(matches));
      if (onSubmit !== download) remove(matches.map((n) => n.id));
    }
    setMenu(null);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot(matches), null, 2));
      setToast("Copied");
    } catch {
      setToast("Clipboard blocked. Use Export in the menu.");
    }
  }
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.isComposing) return;
      const node = e.target;
      if (e.ctrlKey || e.metaKey) {
        if (
          e.key !== "Enter" ||
          e.shiftKey ||
          e.altKey ||
          e.metaKey !== keys.apple ||
          e.ctrlKey === keys.apple
        )
          return;
        if (!destination || !canSend || menu || mini || document.hidden) return;
        if (node !== document.body && node !== document && !panel.current?.contains(node as Node))
          return;
        e.preventDefault();
        sendNotes();
        return;
      }
      if (
        node instanceof Element &&
        node.closest("input, textarea, select, [contenteditable], [role=textbox]")
      )
        return;
      if (e.key === "Escape" && !e.altKey && !e.shiftKey) {
        if (
          document.hidden ||
          (node instanceof Element &&
            node.closest("dialog,[role=dialog],[role=menu]") &&
            !panel.current?.contains(node))
        )
          return;
        if (!cancel()) return;
      } else if (e.altKey && e.shiftKey) {
        if (e.code === "KeyM") toggleMic();
        else if (e.code === "KeyN") write();
        else if (e.code === "KeyP") {
          setMenu(null);
          setMini(!mini);
        } else return;
      } else return;
      e.preventDefault();
    }
    function outside(e: MouseEvent) {
      if (
        menu &&
        menu !== "discard" &&
        e.target instanceof Element &&
        !e.target.closest("[data-point-review] :is(.pr-more,.pr-popover)")
      )
        setMenu(null);
    }
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside, true);
    };
  });
  const name = destination ? providerName(destination) + " · " + destination.title : "Point Review";
  const actions = {
    advance,
    escapeId: menu || search || speaking || mic.transcribing ? undefined : latest?.id,
    update,
    remove: (id: number) => remove([id]),
    retain: (id: number) => update(id, {}),
    retarget: setPicking,
    locked: delivery.locked,
    epoch: delivery.activeEpoch,
    elapsed,
  };
  const status = toast || (!mic.partial || delivery.retry ? delivery.message : undefined);
  const live = delivery.live;
  const label = live ? "Live" : "List";
  const mode = destination ? (
    <button
      type="button"
      className="pr-mode"
      data-live={live && mic.voice !== "paused"}
      aria-label={live ? "Switch to list" : "Go live"}
      title={live ? "Queue notes instead" : "Automatically send new spoken notes"}
      aria-pressed={live}
      disabled={delivery.retry}
      onClick={() => {
        setSearch(undefined);
        delivery.mode(!live);
      }}
    >
      <Icon name={live ? "live" : "list"} />
      {label}
    </button>
  ) : null;
  const toggleSize = () => {
    setMini(!mini);
    setMenu(null);
    setPicking(null);
  };
  const sizeLabel = mini ? "Expand review" : "Collapse review";
  const minimize = (
    <Tool
      name={mini ? "expand" : "collapse"}
      label={sizeLabel}
      {...keys.collapse.button}
      title={sizeLabel + " (" + keys.collapse.keys.join(" + ") + ")"}
      onClick={toggleSize}
    />
  );
  let extra: ReactNode;
  if (menu === "discard")
    extra = (
      <div className="pr-dialog">
        <b>
          Discard {counts} unsent {counts === 1 ? "note" : "notes"}?
        </b>
        <div className="pr-row">
          <button type="button" onClick={() => setMenu(null)}>
            Keep reviewing
          </button>
          <button type="button" className="pr-danger" onClick={close}>
            Discard
          </button>
        </div>
      </div>
    );
  else if (menu === "mic")
    extra = <MicSettings mic={mic} apple={keys.apple} done={() => setMenu(null)} />;
  else if (menu === "keys") extra = <Shortcuts keys={keys} />;
  else if (menu === "options")
    extra = (
      <div className="pr-menu">
        <button type="button" onClick={() => setMenu("mic")}>
          <Icon name="mic" />
          Mic settings
          <Icon name="next" />
        </button>
        <button type="button" onClick={() => setMenu("keys")}>
          <Icon name="keys" />
          Keyboard shortcuts
          <Icon name="next" />
        </button>
        <button type="button" disabled={!ready} onClick={exportNotes}>
          <Icon name="download" />
          {!destination && onSubmit !== download ? "Submit review" : "Export JSON"}
        </button>
        <hr />
        <button type="button" disabled={delivery.waiting} onClick={end}>
          <Icon name="stop" />
          End review
        </button>
      </div>
    );
  return (
    <>
      {hovered &&
        !menu &&
        (picking || active) &&
        (!speaking ||
          (speaking.locator === hovered.mark.locator && speaking.route === hovered.mark.route)) && (
          <span
            data-review-highlight={isPoint(hovered.mark) ? "point" : "element"}
            data-listening={!!speaking && isPoint(speaking)}
            aria-hidden="true"
            style={{
              left: hovered.box.left,
              top: hovered.box.top,
              width: hovered.box.width || undefined,
              height: hovered.box.height || undefined,
            }}
          >
            {speaking && isPoint(speaking) && <Waveform level={level} />}
          </span>
        )}
      <div
        className="pr-panel"
        ref={panel}
        role="region"
        aria-label="Point review"
        style={position}
        data-mini={mini}
        data-shortcuts={showKeys && menu !== "discard" ? (keys.apple ? "mac" : "pc") : undefined}
        onPointerEnter={() => setOverPanel(true)}
        onPointerLeave={() => setOverPanel(false)}
      >
        {mini ? (
          <div className="pr-row pr-mini">
            {handle}
            <Microphone
              manual={manual || !!offerMac}
              level={level}
              paused={mic.voice === "paused" && !manual}
              connecting={mic.voice === "on" && !mic.engine}
              active={active}
              toggle={toggleMic}
              shortcut={keys.microphone}
            />
            <button type="button" onClick={expand} className="pr-count">
              {delivery.retry ? "Retry" : live ? "Live" : "List"} · {counts}
            </button>
            {minimize}
          </div>
        ) : (
          <>
            <div className="pr-row pr-top">
              {handle}
              <strong title={name + (destination ? " · " + destination.id.slice(-8) : "")}>
                {name}
              </strong>
              {mode}
              {minimize}
              <Tool
                name="more"
                className="pr-more"
                title={menu ? "Back to review" : "More options"}
                label={menu ? "Back to review" : "More options"}
                aria-expanded={!!menu && menu !== "discard"}
                data-shortcut={menu === "options" ? "Esc" : undefined}
                onClick={() => setMenu(menu ? null : "options")}
              />
              {menu && menu !== "discard" && (
                <Options page={menu} back={() => setMenu("options")}>
                  {extra}
                </Options>
              )}
            </div>
            {menu === "discard" ? (
              extra
            ) : (
              <>
                {!picking && counts > 0 && (
                  <Queue
                    notes={matches}
                    query={search?.query ?? ""}
                    filter={filter}
                    actions={actions}
                  />
                )}
                {mic.partial && <div className="pr-partial">{mic.partial}</div>}
                {status && (
                  <div role="status" data-error={delivery.retry} className="pr-status">
                    {status}
                  </div>
                )}
              </>
            )}
            {menu !== "discard" && (
              <div className="pr-row pr-bottom">
                <Microphone
                  manual={manual || !!offerMac}
                  level={level}
                  paused={mic.voice === "paused" && !manual}
                  connecting={mic.voice === "on" && !mic.engine}
                  active={active}
                  toggle={toggleMic}
                  shortcut={keys.microphone}
                />
                <span
                  className="pr-hint"
                  data-placeholder={
                    active && !target && !mic.transcribing && !picking && !overPanel
                  }
                  data-target={active && !!target && !picking}
                  title={hint}
                >
                  {hint}
                </span>
                {picking ? (
                  <Tool
                    name="close"
                    label="Cancel pick"
                    data-shortcut="Esc"
                    aria-keyshortcuts="Escape"
                    onClick={write}
                  />
                ) : (
                  <>
                    {counts > 0 && (
                      <span className="pr-count" aria-label={matches.length + " matching notes"}>
                        {search ? matches.length + "/" + counts : counts}
                      </span>
                    )}
                    <Tool
                      name="edit"
                      label="Type a note"
                      {...keys.pick.button}
                      title={"Pick a target (" + keys.pick.keys.join(" + ") + ")"}
                      onClick={write}
                    />
                    {counts > 0 && (
                      <Tool
                        name={toast === "Copied" ? "check" : "copy"}
                        label="Copy JSON"
                        onClick={copy}
                        disabled={!ready}
                      />
                    )}
                    {destination && counts > 0 && (
                      <Tool
                        className="pr-send"
                        name={delivery.retry ? "retry" : "send"}
                        label={delivery.retry ? "Retry" : "Send notes"}
                        aria-keyshortcuts={keys.apple ? "Meta+Enter" : "Control+Enter"}
                        data-shortcut={keys.apple ? "⌘↵" : "Ctrl↵"}
                        title={
                          delivery.ready
                            ? sendLabel + " (" + keys.send.join(" + ") + ")"
                            : "Finish notes or pick a replacement for a changed target"
                        }
                        disabled={!canSend}
                        onClick={sendNotes}
                      />
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

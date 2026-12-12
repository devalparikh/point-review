import { useEffect, useRef, useState } from "react";
import { listen, localEnglish, recognizer } from "./speech.js";
import { localMic, type MacInput, type Capture } from "./local-mic.js";
import { anchorFor, type Mark } from "./target.js";
import type { usePointing } from "./pointing.js";

type Voice = "on" | "paused" | "unavailable";
type Utterance = {
  anchor?: WeakRef<Element>;
  mark: Mark | null;
  startMs: number;
  endMs?: number;
  epoch?: number;
};
type Handlers = {
  elapsed: () => number;
  target: ReturnType<typeof usePointing>["active"];
  epoch?: number;
  add: (utterance: Utterance & { mark: Mark }, text: string) => void;
  hold: (hidden: boolean) => void;
};
type Engine = "browser" | "t3";
export type Preference = "auto" | Engine | "manual";
const preferenceKey = "point-review-mic";
export function savedPreference(): Preference {
  try {
    const value = window.localStorage.getItem(preferenceKey);
    if (value === "browser" || value === "t3" || value === "manual") return value;
  } catch {
    /* Optional in private browsing. */
  }
  return "auto";
}

export function useDictation(handlers: Handlers, speechInstance?: string, macInput?: MacInput) {
  const [mac, setMac] = useState(false);
  const [level, setLevel] = useState(0);
  const openMac = macInput
    ? () => {
        if (document.hidden) return;
        pause();
        setMac(true);
        setFailure(undefined);
        setVoice("on");
      }
    : undefined;
  const [preference, setPreference] = useState(savedPreference);
  const [device, setDevice] = useState("");
  const [voice, setVoice] = useState<Voice>(preference === "manual" ? "paused" : "on");
  const [engine, setEngine] = useState<Engine | "mac">();
  const [failure, setFailure] = useState<string>();
  const [partial, setPartial] = useState("");
  const [speaking, setSpeaking] = useState<ReturnType<Handlers["target"]>>(null);
  const [transcribing, setTranscribing] = useState(0);
  const callbacks = useRef(handlers);
  useEffect(() => {
    callbacks.current = handlers;
  });
  const stop = useRef<() => void>(() => {});
  const input = useRef<ReturnType<typeof localMic> | null>(null);
  const [muted, setMuted] = useState(false);
  // Replacing a host adapter while muted must never reopen its microphone.
  const mutedAtStart = useRef(false);
  useEffect(() => {
    mutedAtStart.current = muted;
  }, [muted]);
  const pending = useRef<Utterance | null>(null);
  const processing = useRef(new Set<Utterance>());
  function cancelSpeech() {
    const current = pending.current?.mark ? pending.current : [...processing.current].at(-1);
    if (!current) return false;
    current.mark = null;
    if (current === pending.current) {
      setSpeaking(null);
      setPartial("");
    } else {
      processing.current.delete(current);
      setTranscribing(processing.current.size);
    }
    return true;
  }
  function reset() {
    pending.current = null;
    setSpeaking(null);
    setPartial("");
  }
  function hold(hidden: boolean) {
    reset();
    processing.current.clear();
    setTranscribing(0);
    setLevel(0);
    callbacks.current.hold(hidden);
  }
  function pause(hidden = false) {
    stop.current();
    hold(hidden);
    setMuted(false);
    setEngine(undefined);
    setVoice("paused");
  }
  function toggle() {
    if (document.hidden) return;
    if (engine === "t3" && input.current) {
      if (muted) input.current.resume();
      else {
        input.current.pause();
        hold(false);
      }
      setMuted(!muted);
    } else if (voice === "on") pause();
    else if (mac || preference !== "manual") {
      setFailure(undefined);
      setVoice("on");
    }
  }
  function choose(next: Preference, input = device) {
    if (!mac && preference === next && device === input && voice === "on") {
      if (muted) toggle();
      return;
    }
    setMac(false);
    pause();
    setDevice(input);
    setPreference(next);
    setFailure(undefined);
    try {
      window.localStorage.setItem(preferenceKey, next);
    } catch {
      /* Session only. */
    }
    if (next !== "manual" && !document.hidden) setVoice("on");
  }
  useEffect(() => {
    const hide = () => pause(true);
    const visibility = () => {
      if (document.hidden) hide();
    };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    if (voice !== "on") return;
    let stopped = false;
    let cancel = () => {};
    function begin() {
      if (pending.current) return pending.current;
      const { target, epoch, elapsed } = callbacks.current;
      const pointed = target();
      const mark = pointed?.mark ?? null;
      const startMs = elapsed();
      const utterance = {
        anchor: mark && epoch !== undefined ? anchorFor(mark, pointed?.node) : undefined,
        mark: mark ? { ...mark, atMs: startMs } : null,
        startMs,
        epoch,
      };
      pending.current = utterance;
      setSpeaking(pointed);
      return utterance;
    }
    function end() {
      if (pending.current) pending.current.endMs = callbacks.current.elapsed();
    }
    function add(current: Utterance, text: string) {
      if (!stopped && !document.hidden && current.mark && text)
        callbacks.current.add({ ...current, mark: current.mark }, text);
    }
    function unavailable(reason?: string) {
      if (stopped) return;
      reset();
      processing.current.clear();
      setMuted(false);
      setFailure(reason ?? "unavailable");
      setTranscribing(0);
      setEngine(undefined);
      setVoice("unavailable");
      callbacks.current.hold(false);
    }
    function startLocal(native = false) {
      if (stopped || document.hidden) return;
      reset();
      setEngine(undefined);
      let lastLevel = 0;
      const handlers: Capture = {
        begin: () => !stopped && !document.hidden && !!begin().mark,
        shouldTranscribe: () => !!pending.current?.mark,
        end() {
          if (stopped || document.hidden) return () => {};
          end();
          const current = begin();
          reset();
          if (!current.mark) return () => {};
          processing.current.add(current);
          setTranscribing(processing.current.size);
          return (text) => {
            if (stopped || !processing.current.delete(current)) return;
            setTranscribing(processing.current.size);
            add(current, text);
          };
        },
        reset: () => {
          if (!stopped) reset();
        },
        failed: unavailable,
        ready: () => {
          if (!stopped) setEngine(native ? "mac" : "t3");
        },
        level(value) {
          const now = performance.now();
          if (!stopped && now - lastLevel >= 65) {
            lastLevel = now;
            setLevel(value);
          }
        },
      };
      if (native && macInput) cancel = macInput(handlers);
      else if (speechInstance) {
        const mic = localMic(speechInstance, handlers, device);
        input.current = mic;
        cancel = () => {
          mic.stop();
          input.current = null;
        };
      } else unavailable();
    }
    function fallback(reason?: string) {
      // A denied mic never triggers a second permission request via a different engine.
      if (
        preference === "auto" &&
        speechInstance &&
        reason !== "not-allowed" &&
        reason !== "service-not-allowed"
      )
        startLocal();
      else unavailable(reason);
    }
    function startBrowser() {
      if (stopped || document.hidden) return;
      setEngine("browser");
      let switched = false;
      const abort = listen({
        begin,
        end,
        interim: (text) => {
          if (begin().mark) setPartial(text);
        },
        final: (text) => {
          add(begin(), text);
          reset();
        },
        reset,
        unavailable: (reason) => {
          switched = true;
          fallback(reason);
        },
      });
      if (!switched) cancel = abort;
    }
    async function start() {
      if (mac) return startLocal(true);
      if (preference === "t3") return startLocal();
      const Local = recognizer();
      if (Local?.available) {
        try {
          if ((await Local.available(localEnglish)) !== "available") return fallback();
        } catch {
          return fallback();
        }
      }
      startBrowser();
    }
    stop.current = () => {
      if (stopped) return;
      stopped = true;
      cancel();
      pending.current = null;
    };
    if (document.hidden) pause(true);
    else if (mutedAtStart.current) pause();
    else void start().catch(() => unavailable("capture"));
    return stop.current;
  }, [voice, preference, device, speechInstance, mac, macInput]);
  return {
    voice: muted ? ("paused" as const) : voice,
    muted,
    mac,
    openMac,
    level,
    engine,
    device,
    preference,
    choose,
    hasT3: !!speechInstance,
    failure,
    toggle,
    cancelSpeech,
    pause,
    partial,
    speaking,
    transcribing,
  };
}

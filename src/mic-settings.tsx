"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./controls.js";
import type { Preference, useDictation } from "./dictation.js";
import { localEnglish, recognizer } from "./speech.js";

type Mic = ReturnType<typeof useDictation>;

function MicHelp({
  label,
  text,
  active,
  show,
}: {
  label: string;
  text: string;
  active: string;
  show: (label: string) => void;
}) {
  const open = active === label;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const tooltip = tip.current!;
    const menu = button.closest(".pr-popover")!;
    function place() {
      const row = button.getBoundingClientRect();
      const box = menu.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = tooltip;
      const left = box.left - width - 8;
      const right = box.right + 8;
      const side = left >= 8 || right + width <= window.innerWidth - 8;
      const x = side ? (left >= 8 ? left : right) : row.right - width;
      const y = side
        ? row.top + (row.height - height) / 2
        : row.top > height + 16
          ? row.top - height - 6
          : row.bottom + 6;
      tooltip.style.left = Math.max(8, Math.min(x, window.innerWidth - width - 8)) + "px";
      tooltip.style.top = Math.max(8, Math.min(y, window.innerHeight - height - 8)) + "px";
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        show("");
      }
    }
    place();
    document.addEventListener("keydown", dismiss, true);
    menu.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("keydown", dismiss, true);
      menu.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [open, show]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="pr-mic-help"
        aria-label={"About " + label}
        aria-describedby={open ? id : undefined}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") show(label);
        }}
        onPointerLeave={() => {
          if (open) show("");
        }}
        onFocus={() => show(label)}
        onBlur={() => {
          if (open) show("");
        }}
        onClick={() => show(label)}
      >
        <Icon name="info" />
      </button>
      {open && (
        <span id={id} ref={tip} role="tooltip" className="pr-mic-tip">
          {text}
        </span>
      )}
    </>
  );
}

export function MicSettings({ mic, apple, done }: { mic: Mic; apple: boolean; done: () => void }) {
  const [activeHelp, showHelp] = useState("");
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [pack, setPack] = useState("");
  const Local = recognizer();
  useEffect(() => {
    let current = true;
    Local?.available?.(localEnglish)
      .then((value) => {
        if (current) setPack(value);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [Local]);
  useEffect(() => {
    let current = true;
    const devices = window.navigator.mediaDevices;
    function refresh() {
      devices
        ?.enumerateDevices?.()
        .then((list) => {
          if (current)
            setInputs(
              list.filter(
                (input) =>
                  input.kind === "audioinput" &&
                  input.deviceId &&
                  input.deviceId !== "default" &&
                  input.label,
              ),
            );
        })
        .catch(() => {});
    }
    if (mic.engine !== "t3") return;
    refresh();
    devices?.addEventListener?.("devicechange", refresh);
    return () => {
      current = false;
      devices?.removeEventListener?.("devicechange", refresh);
    };
  }, [mic.engine]);
  async function install() {
    setPack("installing");
    try {
      const installed = await Local?.install?.(localEnglish);
      setPack(installed ? "available" : "failed");
    } catch {
      setPack("failed");
    }
  }
  const manual = apple ? "Type or dictate" : "Keyboard";
  const fallback = apple
    ? "Option-click an element. Type or use your Mac’s Dictation shortcut, then press ⌘ Return to send."
    : "Alt-click an element to type. Press Ctrl + Enter to send.";
  const blocked = mic.failure === "not-allowed" || mic.failure === "service-not-allowed";
  const showHelper = mic.openMac && (mic.mac || mic.voice === "unavailable");
  function status() {
    if (mic.voice === "unavailable") {
      if (mic.failure === "mac-denied")
        return "Allow Point Review Mic in System Settings → Privacy & Security → Microphone.";
      if (mic.failure === "busy") return "End the other mic session and try again.";
      if (mic.failure === "no-input") return "Check your microphone input and try again.";
      if (mic.mac) return "Mac helper stopped. Open it again or choose another input.";
      return blocked
        ? "Mic access blocked. Allow microphone access and retry."
        : "Mic unavailable. Try another input.";
    }
    if (mic.preference === "manual" && !mic.mac) return fallback;
    if (mic.voice === "paused")
      return mic.muted ? "Paused · Mic muted for quick resume" : "Paused · Mic off";
    if (mic.mac)
      return mic.engine
        ? "Listening via Mac helper · Parakeet"
        : "Check your Mac for the Point Review Mic window.";
    if (mic.engine === "browser") return "Listening · On-device browser speech";
    if (mic.engine === "t3") return "Listening · T3 Parakeet";
    return "Connecting mic…";
  }
  const options: [Preference, string, string][] = [
    [
      "auto",
      "Automatic",
      mic.hasT3
        ? "Uses your browser’s on-device speech first. If it’s unavailable, T3 Parakeet transcribes your voice."
        : "Uses on-device speech if your browser supports it. You can always type a note.",
    ],
    [
      "t3",
      "T3 · Parakeet",
      "Your browser captures your voice. T3’s Parakeet model turns it into text on the Mac running the preview.",
    ],
    [
      "browser",
      "Browser · On device",
      "Your browser turns speech into text on this device using its local English speech pack.",
    ],
    ["manual", manual, fallback],
  ];
  return (
    <section className="pr-settings" aria-label="Mic settings">
      <div className="pr-engines">
        {options.map(([key, label, help]) => {
          const disabled =
            (key === "t3" && !mic.hasT3) ||
            (key === "browser" &&
              (!Local ||
                ["downloadable", "unavailable", "downloading", "installing", "failed"].includes(
                  pack,
                )));
          const selected = !mic.mac && key === mic.preference;
          return (
            <div className="pr-engine" key={key}>
              <button
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => mic.choose(key)}
              >
                {label}
                {disabled ? (
                  <small>
                    {key === "t3"
                      ? "Not connected"
                      : pack === "downloadable"
                        ? "Setup needed"
                        : "Unavailable"}
                  </small>
                ) : selected ? (
                  <Icon name="check" />
                ) : null}
              </button>
              <MicHelp active={activeHelp} show={showHelp} label={label} text={help} />
            </div>
          );
        })}
        {showHelper && (
          <div className="pr-engine pr-helper">
            <button
              type="button"
              aria-pressed={mic.mac}
              onClick={() => {
                if (!mic.mac || mic.voice !== "on") mic.openMac?.();
                done();
              }}
            >
              {mic.mac && mic.voice === "on" ? "Mac helper" : "Open Mac helper"}{" "}
              {mic.mac && <Icon name="check" />}
            </button>
            <MicHelp
              active={activeHelp}
              show={showHelp}
              label="Mac helper"
              text="Opens Point Review Mic on the Mac running the preview. Allow access there to use that Mac’s microphone with Parakeet."
            />
          </div>
        )}
      </div>
      {mic.engine === "t3" && inputs.length > 0 && (
        <label>
          Microphone
          <select value={mic.device} onChange={(e) => mic.choose(mic.preference, e.target.value)}>
            <option value="">System default</option>
            {inputs.map((input) => (
              <option key={input.deviceId} value={input.deviceId}>
                {input.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="pr-mic-state" role="status">
        {status()}
      </div>
      {mic.muted && (
        <button className="pr-wide" type="button" onClick={() => mic.pause()}>
          <Icon name="micOff" /> Turn off microphone
        </button>
      )}
      {Local?.install && ["downloadable", "installing", "failed"].includes(pack) && (
        <button
          className="pr-wide"
          disabled={pack === "installing"}
          type="button"
          onClick={install}
        >
          {pack === "installing"
            ? "Installing English…"
            : pack === "failed"
              ? "Retry English download"
              : "Install on-device English"}
        </button>
      )}
    </section>
  );
}

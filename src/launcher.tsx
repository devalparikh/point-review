"use client";
import { useState } from "react";
import { ThreadPicker, type Destination } from "./destination.js";
import type { PointReviewProps } from "./index.js";
import { Session } from "./session.js";
import { Icon } from "./controls.js";
import { reviewStyles } from "./styles.js";

export function ReviewLauncher({
  pathname,
  onSubmit,
  harnesses = false,
  macInput,
}: PointReviewProps) {
  const [session, setSession] = useState<
    "picker" | { destination: Destination | null; live: boolean; speechInstance?: string }
  >();
  const close = () => setSession(undefined);
  return (
    <aside data-point-review="">
      <style>{reviewStyles}</style>
      {!session ? (
        <button
          className="pr-launch"
          type="button"
          title={
            harnesses
              ? "Choose a thread or start a local review"
              : "Start with on-device microphone"
          }
          onClick={() => setSession(harnesses ? "picker" : { destination: null, live: false })}
        >
          <Icon name="mic" />
          Start review
        </button>
      ) : session === "picker" ? (
        <ThreadPicker
          choose={(destination, live = false, speechInstance) =>
            setSession({ destination, live, speechInstance })
          }
          close={close}
        />
      ) : (
        <Session
          macInput={macInput}
          speechInstance={session.speechInstance}
          route={pathname?.split(/[?#]/, 1)[0]}
          destination={session.destination}
          initialLive={session.live}
          onSubmit={onSubmit}
          close={close}
        />
      )}
    </aside>
  );
}

"use client";

import { useEffect, useState } from "react";
import type { Review } from "./delivery.js";
import { savedPreference } from "./dictation.js";
import { Tool, Icon } from "./controls.js";

type Thread = {
  id: string;
  title: string;
  provider: "codex" | "claude";
  host: string;
  blocked?: string | null;
  approximate?: boolean;
};
export function providerName(thread: Thread) {
  return thread.provider === "claude" ? "Claude Code" : "Codex";
}
function identity({ provider, host, id }: Thread) {
  return JSON.stringify({ provider, host, id });
}
export type Listing = {
  t3Speech?: boolean;
  instance: string;
  project: string;
  projectId: string;
  threads: Thread[];
  notices: string[];
};
export type Destination = Thread & { instance: string; project: string };
export type Receipt = { state: "sent" | "queued" | "failed" | "unknown"; message: string };

async function post(body: object, timeout = 12000) {
  const response = await fetch("/__point-review", {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "origin",
    redirect: "error",
    mode: "same-origin",
    headers: { "content-type": "application/json", "x-point-review": "1" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error("Bridge unavailable");
  return response.json();
}

export async function send(
  destination: Destination,
  requestId: string,
  review: Review,
): Promise<Receipt> {
  try {
    const result = await post(
      {
        action: "send",
        instance: destination.instance,
        threadId: destination.id,
        provider: destination.provider,
        host: destination.host,
        requestId,
        review,
      },
      destination.provider === "claude" ? 135000 : 12000,
    );
    if (["sent", "queued", "failed", "unknown"].includes(result?.state)) return result;
  } catch {
    // Replay this exact request against the same process to retrieve its receipt.
  }
  return { state: "unknown", message: "Connection lost. Retry to check delivery." };
}

function Choices({
  listing,
  choose,
}: {
  listing: Listing;
  choose: (destination: Destination, live: boolean) => void;
}) {
  const storageKey = "point-review:" + listing.projectId;
  const [mic] = useState(savedPreference);
  const [saved] = useState(() => {
    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const eligible = listing.threads.filter((thread) => !thread.blocked);
  const previous = eligible.find((thread) => identity(thread) === saved);
  const [candidate, setCandidate] = useState<Thread | undefined>(previous ?? eligible[0]);
  function confirm(live: boolean) {
    if (!candidate || candidate.blocked) return;
    try {
      window.localStorage.setItem(storageKey, identity(candidate));
    } catch {
      /* Storage is optional in private browsing. */
    }
    choose({ ...candidate, project: listing.project, instance: listing.instance }, live);
  }
  return (
    <>
      {saved && !previous && (
        <small role="status">Last thread unavailable. Choose a destination.</small>
      )}
      {listing.threads.length > 0 && (
        <select
          aria-label="Choose thread"
          value={candidate ? identity(candidate) : ""}
          onChange={(event) =>
            setCandidate(eligible.find((thread) => identity(thread) === event.target.value))
          }
        >
          {!candidate && (
            <option value="" disabled>
              No available threads
            </option>
          )}
          {listing.threads.map((thread) => (
            <option key={identity(thread)} value={identity(thread)} disabled={!!thread.blocked}>
              {providerName(thread)} · {thread.title} · {thread.id.slice(-8)}
              {thread.blocked ? " · " + thread.blocked : ""}
            </option>
          ))}
        </select>
      )}
      {candidate ? (
        <>
          <small>
            {candidate === previous
              ? "Last choice"
              : candidate === eligible[0]
                ? "Suggested"
                : "Selected"}{" "}
            · {listing.project} · {candidate.host}
          </small>
          {candidate.provider === "claude" && (
            <small>Keep the finished Claude session closed until delivery completes.</small>
          )}
          <div className="pr-row pr-options">
            <button
              type="button"
              title={
                mic === "manual"
                  ? "Collect typed notes"
                  : "Start the mic and collect notes for later"
              }
              onClick={() => confirm(false)}
            >
              <Icon name="list" />
              Start list
            </button>
            <button
              type="button"
              className="pr-primary"
              title={
                mic === "manual"
                  ? "Start with the microphone off"
                  : "Start the mic and send spoken notes automatically"
              }
              onClick={() => confirm(true)}
            >
              <Icon name="live" />
              Start live
            </button>
          </div>
        </>
      ) : (
        <small role="status">
          No available threads. Choose Local draft or refresh after starting a compatible session.
        </small>
      )}
      {eligible.some((t) => t.approximate) && (
        <small>Claude recency uses start time where activity is unavailable.</small>
      )}
      {listing.notices.length > 0 && (
        <details open={!candidate}>
          <summary>Connection details</summary>
          {listing.notices.map((notice) => (
            <small key={notice}>{notice}</small>
          ))}
        </details>
      )}
    </>
  );
}

export function ThreadPicker({
  choose,
  close,
}: {
  choose: (destination: Destination | null, live?: boolean, speechInstance?: string) => void;
  close: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [listing, setListing] = useState<Listing>();
  const [status, setStatus] = useState("Finding local threads…");
  useEffect(() => {
    let current = true;
    post({ action: "list" })
      .then((result) => {
        if (!current) return;
        if (result.threads) setListing(result);
        else setStatus(result.message);
      })
      .catch(() => {
        if (current) setStatus("Bridge offline. Start your local review server.");
      });
    return () => {
      current = false;
    };
  }, [attempt]);
  const speechInstance = listing?.t3Speech ? listing.instance : undefined;
  return (
    <form className="pr-panel pr-picker" onSubmit={(event) => event.preventDefault()}>
      <div className="pr-row">
        <strong>Choose a thread</strong>
        <Tool name="close" label="Close" onClick={close} />
      </div>
      {listing ? (
        <Choices
          listing={listing}
          choose={(destination, live) => choose(destination, live, speechInstance)}
        />
      ) : (
        <small role="status">{status}</small>
      )}
      <div className="pr-row pr-choices">
        <button
          type="button"
          onClick={() => {
            setAttempt((n) => n + 1);
            setListing(undefined);
            setStatus("Finding local threads…");
          }}
        >
          Refresh
        </button>
        <button type="button" onClick={() => choose(null, false, speechInstance)}>
          Local draft
        </button>
      </div>
    </form>
  );
}

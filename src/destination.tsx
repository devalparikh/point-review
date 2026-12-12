"use client";

import { useEffect, useState } from "react";
import type { Review } from "./index.js";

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
  choose: (destination: Destination) => void;
}) {
  const storageKey = "point-review:" + listing.projectId;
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
  function confirm() {
    if (!candidate || candidate.blocked) return;
    try {
      window.localStorage.setItem(storageKey, identity(candidate));
    } catch {
      /* Storage is optional in private browsing. */
    }
    choose({ ...candidate, project: listing.project, instance: listing.instance });
  }
  return (
    <>
      <small>Local · {listing.project}</small>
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
              {providerName(thread)} · {thread.id.slice(-8)} · {thread.title}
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
            · {candidate.host}
          </small>
          {candidate.provider === "claude" && (
            <small>Keep the finished Claude session closed until delivery completes.</small>
          )}
          <small>Sending may use a remote model and count toward your plan.</small>
          <button type="button" data-primary="true" onClick={confirm}>
            Use thread
          </button>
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
  choose: (destination: Destination | null) => void;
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
        if (current) setStatus("Bridge offline. Start the preview with npm run review.");
      });
    return () => {
      current = false;
    };
  }, [attempt]);
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <div>
        <strong>Review destination</strong>
        <button type="button" onClick={close}>
          Close
        </button>
      </div>
      {listing ? (
        <Choices listing={listing} choose={choose} />
      ) : (
        <small role="status">{status}</small>
      )}
      <div>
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
        <button type="button" onClick={() => choose(null)}>
          Local draft
        </button>
      </div>
    </form>
  );
}

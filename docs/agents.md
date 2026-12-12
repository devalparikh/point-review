# Connect a coding session

Local drafts work without a CLI, account or bridge. For direct delivery, mount
`<PointReview harnesses />` and register the bridge on the **same origin** as your app. Use Node 24
and a trusted, loopback-only HTTP development server. This example wraps your existing request
handler. Pass the project checkout path as the second argument to `reviewHandler` if the server
starts from a different directory.

```js
import { createServer } from "node:http";
import { reviewHandler } from "@devalparikh/point-review/bridge";

export function startPreview(handleAppRequest, port = 3000) {
  const review = reviewHandler(port);
  return createServer((request, response) => {
    if (request.url === "/__point-review") {
      return review(request, response);
    }
    return handleAppRequest(request, response);
  }).listen(port, "127.0.0.1");
}
```

Never expose this endpoint through a tunnel, proxy or production route. Any script running on the
preview origin shares access to the bridge. Only use it with trusted development pages.

Select **Start review** and check the provider, thread name and ID. Choose **Start live** to send
new spoken notes automatically or **Start list** to review notes before sending. **Local draft**
keeps the session disconnected. The destination stays fixed until you end the review. Provider usage
may apply.

## Local T3 dictation

On Apple silicon, enable the experimental adapter with
`reviewHandler(port, process.cwd(), { t3Speech: true })`. It looks for T3 Code in Applications and
its installed Parakeet Unified English 0.6B model. It uses the desktop app’s bundled speech runtime,
so compatibility depends on the installed T3 version. No model is downloaded. The browser needs
microphone permission and a content security policy that permits the audio worklet.

When T3 is the active engine, the browser sends each targeted utterance to the same loopback bridge
for transcription, including in Local draft. Audio is processed in memory. Only the text and target
details go to the selected coding thread.

## Set up a provider

For Codex, run these commands in separate terminals in the same project checkout on a trusted
single-user machine. Keep the client open with the desired thread selected. Keep the experimental
listener on loopback and stop it when finished.

```sh
codex app-server --listen ws://127.0.0.1:4500
codex --remote ws://127.0.0.1:4500 resume
```

For Claude Code, use an existing login and a compatible `claude` executable on PATH. Run
`claude agents --json --all` to see available background sessions. Only completed sessions without a
running process are eligible. Optionally install `@anthropic-ai/claude-agent-sdk` as a development
dependency for more accurate session ordering.

## Destination and reload

The first suggestion is your last confirmed choice for this project if it is still eligible.
Otherwise the picker suggests the most recently active eligible thread and flags an unavailable
saved choice. Confirm the destination each time. Only the provider, host and full ID are saved in
browser local storage under a hash of the local machine name and full checkout path. No titles,
notes or credentials are saved there. Browser storage is per origin.

Codex activity uses recency, update or creation timestamps. For Claude Code, the bridge can use the
official [Agent SDK](https://platform.claude.com/docs/en/agent-sdk/typescript#listsessions) for
project-scoped `lastModified` metadata. The adapter uses
`listSessions({ dir, includeWorktrees: false })` and joins on the full session ID. It never fetches
messages. If metadata is unavailable, the UI flags the fallback to Claude's session start time.

## What reaches Claude Code

- Discovery calls
  [`claude agents --json --all`](https://code.claude.com/docs/en/agent-view#read-session-state-from-a-script).
  The adapter requires a 2.x CLI at least 2.1.285. Only a unique full session UUID in the exact
  checkout with `kind: background`, `state: done`, no PID, no live status and no pending request can
  receive a review. Interactive, attached, idle-but-running, stopped and blocked sessions stay
  unavailable. Use **Local draft** and the copy button for those.
- The bridge takes an exclusive temporary lock per session, checks state again and invokes
  [non-interactive resume](https://code.claude.com/docs/en/headless) with the exact UUID. The
  arguments are
  `claude -p --resume <uuid> --output-format json --tools "" --strict-mcp-config --disable-slash-commands`.
  Use a CLI that supports those flags and a local login. The bridge excludes project-local npm
  binaries and app secrets from the child environment. A plain text prefix and the review JSON go
  over stdin with no shell. Built-in tools are disabled for this review turn. Check the response in
  the selected conversation. Claude provides feedback only in this mode.
- Keep the session closed until the result returns. The lock coordinates Point Review instances
  sharing the same temporary directory. It cannot stop another terminal from independently opening
  the conversation during that window.
  [Claude's session documentation](https://code.claude.com/docs/en/sessions) warns that concurrent
  writers can lose messages. Redirected input cannot attach to a live background process, and `--bg`
  can create a copy, so the bridge uses neither a live attachment nor background dispatch.
- Only a successful JSON result with the original full session UUID counts as sent. A timeout,
  mismatched UUID or lost acknowledgement holds the batch for inspection. Verify it in Claude before
  recreating the note. If the session drops out of the roster, the app keeps your draft and never
  redirects it to another provider.

## What reaches Codex

The [app-server protocol](https://developers.openai.com/codex/app-server/) and its WebSocket
transport are version-sensitive. Tested with `codex-cli 0.159.0-alpha.3`. The queue methods are
**experimental**. Verify the installed contract with
`codex app-server generate-ts --experimental --out /tmp/point-review-schema`. See
`ClientRequest.ts`, `v2/ThreadQueueAddParams.ts`, `v2/QueuedSubmission.ts` and `v2/ThreadStatus.ts`.

- The same-origin POST handler connects to the fixed loopback server. No token, arbitrary RPC
  endpoint, history import, or account-wide sync.
- Discovery uses `thread/loaded/list` and `thread/read` without turns. Only local top-level threads
  with an exact checkout path match are offered. Independently running terminals, other app-server
  processes, unloaded history and sessions owned by other clients stay outside the picker.
- Each send rechecks the selected ID, checkout, local environment, direct input capability, status
  and queue support. Questions, approval requests and unknown states hold the draft. Resolve these
  in Codex and choose **Retry**. Ordinary busy turns use `thread/queue/add` with a unique
  `clientUserMessageId`. No steering, approval responses, thread creation or fallback destination.
- **Queued** means Codex acknowledged the item and it was still pending, or a follow-up queue read
  was inconclusive. **Sent** means acknowledged and no longer in the queue. Check the thread for
  execution results. Neither status guarantees that Codex completed the work.
- The bridge remembers request hashes and receipts in memory. Retry after a lost browser response
  reuses the exact request. If Codex's acknowledgement itself is lost or the bridge restarts,
  delivery can remain uncertain. Check the thread before recreating the note. The original batch
  stays locked to avoid an accidental duplicate. Definite failures remain editable.

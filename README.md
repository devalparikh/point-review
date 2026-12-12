# Point Review

Point at an element in your app and say what you’d change, or type a note. Point Review keeps the
page and selector with each note as you navigate. Copy the feedback as JSON, save it to a file or
send it to your coding session.

<a href="https://github.com/devalparikh/point-review/raw/refs/heads/main/docs/point-review.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/point-review-still.webp">
    <img src="docs/point-review.webp" width="960" alt="A reviewer selects Add, asks to rename it to Add to bag, then requests a delivery date next to Shipping. Both notes appear in the copied JSON with their page and selector.">
  </picture>
</a>

[Watch the demo with sound](https://github.com/devalparikh/point-review/raw/refs/heads/main/docs/point-review.mp4)
· 26 seconds · 1080p

The demo uses a synthetic voice and simulated speech recognition. In your app, **Speak** uses your
browser’s on-device recognition.

## Start a local review

Install the public release in a React 18 or 19 app. This command works without a GitHub login.

```sh
npm install --save-dev https://github.com/devalparikh/point-review/releases/download/v0.1.0/devalparikh-point-review-0.1.0.tgz
```

If your project already uses
[GitHub Packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry),
map the scope to its registry and use your existing package read access.

```sh
npm config set @devalparikh:registry https://npm.pkg.github.com --location=project
npm install --save-dev @devalparikh/point-review@0.1.0
```

Mount the component once in a layout that stays mounted across navigation. Keep it outside forms.

```tsx
import { PointReview } from "@devalparikh/point-review";
import type { ReactNode } from "react";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <PointReview />
    </>
  );
}
```

Open your development server on `localhost` or `127.0.0.1` in a top-level tab. The component
includes its own styles and needs no server integration for local drafts.

1. Choose **Start review**, then click an element. For example, pick the **Add** button on a product
   page. The click selects the button without activating it.
2. Choose **Speak** and say “Change this to ‘Add to bag.’” You can also type your note. **Retarget**
   moves the note to another element without losing the text. Escape cancels a pick.
3. Open the bag, choose **Mark** and select **Shipping**. Click **Speak** again and say “Show the
   delivery date here.”
4. Review the list. Choose **Copy JSON** for the clipboard or **Export JSON** for a file. Enter in a
   note also exports the review. Reloading, unmounting the panel or discarding clears the draft.

The panel stays hidden during server rendering, in frames, on remote origins and in production. Your
bundler must replace `process.env.NODE_ENV` at build time. The package also provides an empty
component for bundlers that select the `production` export condition.

## Component API

All props are optional. TypeScript consumers can import `PointReviewProps` and `Review`.

| Prop        | Behavior                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------- |
| `pathname`  | Supply the current path from a router, or omit it to follow browser navigation.                 |
| `onSubmit`  | A synchronous callback that receives the review instead of downloading a local file.            |
| `harnesses` | Set to `true` to enable the thread picker with the optional server bridge. Defaults to `false`. |

## Connect a coding session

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

Select **Start review** to list eligible sessions. Confirm the provider, name and ID suffix with
**Use thread** or choose **Local draft**. The destination stays fixed for the draft. Enter sends
reviewed notes to the selected session and may consume provider usage. **Copy JSON** and **Save**
remain available.

For automatic delivery of spoken feedback, choose **Go live** before **Speak**. Each recording
requires a click. The panel groups final transcripts for confident targets after a short pause.
Partial speech and typed notes require manual submission. **Pause live** keeps pending speech in the
draft even if you resume before the result arrives. **Stop mic** discards the current utterance.
Hiding the tab pauses Live and cancels the mic. A retry of a failed Live submission sends only the
failed notes.

### Set up a provider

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

## Privacy

Local drafts remain in memory until you export or send them. The default component makes no bridge
requests. Connected reviews send text and target metadata through the chosen provider, whose model
may run remotely. Check the content before sending. An optional `onSubmit` callback controls how
your app handles exported data.

- Version 1 has a `navigation` array of `{ route, atMs }` and `notes` containing
  `click: { route, atMs, role, label, locator }` and `segment: { startMs, endMs, text }`. Times are
  milliseconds from the start of the draft. Speech timing covers the request to audio end or final
  result. A deliberate mark freezes each target independently of callback order.
- Prefer unique `data-review-id`, `id` or `data-testid`. Positional matches require confirmation
  before manual send. Hover is temporary. Picking consumes clicks, not pointer-down events.
- Use public pathnames and labels. Query strings, fragments, form fields and editable subtrees are
  excluded. Use `data-review-private` for sensitive areas. Secrets in arbitrary visible text, IDs,
  paths or spoken notes cannot be recognized reliably. Treat page metadata as untrusted.
- [On-device speech](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally)
  needs US English support and mic permission. No remote fallback or automatic model install. Hiding
  the page, discarding, removing a note or a 20-second timeout cancels capture. No raw audio,
  screenshots, frames or video are recorded. Submitted text follows the chosen provider’s normal
  usage and history settings.

## Destination and reload

The first suggestion is your last confirmed choice for this project if it is still eligible.
Otherwise the picker suggests the most recently active eligible thread and flags an unavailable
saved choice. Confirm **Use thread** before sending. Live always starts off. Only the provider, host
and full ID are saved in browser local storage under a hash of the local machine name and full
checkout path. No titles, notes or credentials are saved there. Browser storage is per origin.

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
  unavailable. Use **Local draft** and **Copy JSON** for those.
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

## Contributing

Use Node 24. Install the locked development dependencies, then run the checks from this repository.

```sh
npm ci
npm run lint
npm test
npm run build
npm run test:package
npm pack
```

The tests simulate browser and provider behavior without live accounts. The build emits JavaScript
and declarations in `dist/`. To try a change in a separate React app, install the tarball produced
by `npm pack` with `npm install --save-dev /path/to/devalparikh-point-review-0.1.0.tgz`.

## License

[MIT](./LICENSE)

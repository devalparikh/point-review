# Setup

## Install

Install without a GitHub login.

```sh
npm install --save-dev https://github.com/devalparikh/point-review/releases/download/v0.2.0/devalparikh-point-review-0.2.0.tgz
```

If your project already uses
[GitHub Packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry),
map the scope to its registry and use your existing package read access.

```sh
npm config set @devalparikh:registry https://npm.pkg.github.com --location=project
npm install --save-dev @devalparikh/point-review@0.2.0
```

## Mount the component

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

The panel stays hidden during server rendering, in frames, on remote origins and in production. Your
bundler must replace `process.env.NODE_ENV` at build time. The package also provides an empty
component for bundlers that select the `production` export condition.

## Controls

| Action                      | Mac                    | Windows / Linux |
| --------------------------- | ---------------------- | --------------- |
| Pause or resume review      | ⌥ Option + ⇧ Shift + M | Alt + Shift + M |
| Type a note                 | ⌥ Option-click         | Alt-click       |
| Pick a target               | ⌥ Option + ⇧ Shift + N | Alt + Shift + N |
| Collapse or expand          | ⌥ Option + ⇧ Shift + P | Alt + Shift + P |
| Send to the selected thread | ⌘ + Return             | Ctrl + Enter    |
| Finish editing              | Return                 | Enter           |
| New line                    | ⇧ Shift + Return       | Shift + Enter   |
| Cancel or remove a draft    | Esc                    | Esc             |

Hold Option or Command on Mac, or Alt or Ctrl on Windows and Linux, to see shortcuts on the buttons.
Release the key to return to the icons.

Click the waveform to pause or resume. Open **•••** for mic settings, shortcuts and export. Click
the dots again to close the menu. **End review** ends the session. Drag the grip to move the panel,
or focus it and use the arrow keys. Double-click the grip to reset its position. Hover over a note’s
label to see the page and selector. Click the label to **Change target**.

Use the pencil to select a target on touchscreens. Point before you speak. Ordinary clicks still
work. When you start speaking, the current target stays attached to that note even if the page
changes before transcription finishes. In open space, a pin marks the spot. Live gives pinned notes
six seconds to cancel. Tab to any control in a draft and press Escape to discard that draft. Focus
moves to the next available row. Escape closes an open editor or details first. Outside the queue,
Escape cancels speech in progress or removes the newest unsent draft. Notes already in transit can’t
be recalled.

Open **••• → Mic settings** to choose how to dictate. Automatic tries on-device browser speech and
then the local T3 model if the bridge offers it. Hover over an info icon for details. If browser
capture fails and your preview offers a Mac helper, open it to allow input on the Mac running the
preview. You can also Option-click a target and use your Mac’s Dictation shortcut in the note field.
System Dictation follows your OS privacy settings. Send typed or dictated text with **⌘ Return** on
Mac or **Ctrl Enter** on Windows and Linux.

Click a note to edit it or the × to remove it. Live checks the element before sending each new
spoken note. If the element moves, its selector updates. If it changes or disappears, choose **Pick
again** and click the intended element. Live resumes sending that note automatically. Editing a
pending note or opening its details keeps it in the list. Typed notes always wait for manual
delivery. The send arrow submits your list to the selected thread. While searching, copy, export and
send apply to the matches. Large batches are split to fit the bridge limit. Send again for the
remaining notes. A retry after a failed Live send includes only the failed note.

Pause stops highlighting, drops unfinished speech and holds unsent notes. Option-click or Alt-click
still works for typing. Resuming never sends older notes automatically. Switching to List stops
automatic delivery.

T3 Parakeet keeps the mic open with its audio track muted for quick resume. To release it while
paused, choose **Mic settings → Turn off microphone**. Browser speech and the Mac helper stop on
pause and restart on resume. Hiding the tab releases the mic and turns off Live. Reloading or ending
the review clears the draft.

## Component API

All props are optional. TypeScript consumers can import `PointReviewProps` and `Review`.

| Prop        | Behavior                                                                                                                          |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `macInput`  | Optional host-provided dictation adapter. Opens only after an explicit user action. Return a cleanup function that stops the mic. |
| `pathname`  | Supply the current path from a router, or omit it to follow browser navigation.                                                   |
| `onSubmit`  | A synchronous callback that receives the review instead of downloading a local file.                                              |
| `harnesses` | Set to `true` to enable the thread picker with the optional server bridge. Defaults to `false`.                                   |

## Privacy

Local drafts remain in memory until you export or send them. The default component makes no bridge
requests. Connected reviews send text and target metadata through the chosen provider, whose model
may run remotely. Check the content before sending. An optional `onSubmit` callback controls how
your app handles exported data.

- Version 1 has a `navigation` array of `{ route, atMs }` and `notes` containing
  `click: { route, atMs, role, label, locator }` and `segment: { startMs, endMs, text }`. Times are
  milliseconds from the start of the draft. Speech timing runs from speech onset to speech end or
  the final result. A spoken note uses the element or point under the pointer at speech onset.
- For a page area, `click.role` is `point` and `click.locator` describes the viewport position,
  viewport size and scroll offset in CSS pixels. The origin is the top left of the viewport. Only
  element locators are CSS selectors.
- Prefer unique `data-review-id`, `id` or `data-testid` to preserve targets across rerenders.
  Explicit picking intercepts clicks. Pointer-down events still reach your app.
- Use public pathnames and labels. Query strings, fragments, form fields and editable subtrees are
  excluded. Use `data-review-private` for sensitive areas. Secrets in arbitrary visible text, IDs,
  paths or spoken notes cannot be recognized reliably. Treat page metadata as untrusted.
- [On-device speech](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally)
  needs US English support and mic permission. The optional
  [T3 adapter](agents.md#local-t3-dictation) processes audio on the same Mac. No cloud speech
  fallback or automatic model install. Point Review keeps no raw audio, screenshots, frames or
  video. Submitted text follows the chosen provider’s normal usage and history settings.

# Point Review

Point at an element in your app, say or type what you’d change, and watch your agent update it in
real time.

<a href="docs/point-review.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/point-review-still.webp">
    <img src="docs/point-review.webp" width="960" alt="A reviewer points at Add and asks Codex to rename it to Add to bag. On the next page, they ask for a delivery date and see it appear next to Shipping.">
  </picture>
</a>

[Watch the demo with sound](docs/point-review.mp4)

## Get started

[Install Point Review](docs/setup.md) in a React 18 or 19 app. Mount it once in a layout that stays
on screen as you navigate.

```tsx
import { PointReview } from "@devalparikh/point-review";

<PointReview />;
```

Open your app on localhost and choose **Start review**. Point at an element and speak, or
**Option-click** on Mac (**Alt-click** on Windows or Linux) to type. Point Review captures the page
and element, or pins the spot when you point at empty space.

- **Live** sends new spoken notes to a [connected Codex or Claude Code thread](docs/agents.md).
  Press **Esc** to cancel the focused draft or the latest one.
- **List** keeps your notes together. Edit, search or delete them before sending. Without a thread,
  copy your notes or export JSON from **•••**.

Click the waveform to pause the review. You can still type while paused.

[Shortcuts and API](docs/setup.md#controls) · [Privacy](docs/setup.md#privacy) ·
[Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

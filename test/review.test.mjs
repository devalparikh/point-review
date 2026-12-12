import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { PointReview } from "../src/index.tsx";
import { describeTarget } from "../src/target.ts";

const dom = new JSDOM("<main></main><div id='overlay'></div>", {
  url: "http://localhost/shop",
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = window.document;
globalThis.Element = window.Element;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
process.env.NODE_ENV = "test";
const { createRoot } = await import("react-dom/client");
after(() => dom.window.close());

const main = document.querySelector("main");
const host = document.querySelector("#overlay");
const click = (element) => act(() => element.click());
const press = (label) =>
  click([...host.querySelectorAll("button")].find((btn) => btn.textContent === label));

async function mount(t, harnesses = false) {
  const root = createRoot(host);
  const exported = [];
  const render = (pathname) =>
    act(() => {
      window.history.pushState({}, "", pathname);
      root.render(
        createElement(PointReview, {
          pathname,
          harnesses,
          onSubmit: (review) => exported.push(review),
        }),
      );
    });
  t.after(async () => {
    await act(() => root.unmount());
    delete window.SpeechRecognition;
    main.replaceChildren();
  });
  await render("/shop?token=secret#private");
  await press("Start review");
  return { render, exported };
}

test("the second Add and Cart Total keep their own speech intervals when results arrive backwards", async (t) => {
  const recordings = [];
  window.SpeechRecognition = class {
    processLocally = false;
    start() {
      assert.equal(this.processLocally, true);
      recordings.push(this);
    }
    abort() {
      this.aborted = true;
    }
    reply(transcript) {
      this.onresult({ results: [{ isFinal: true, 0: { transcript } }] });
    }
  };
  const { render, exported } = await mount(t);
  main.innerHTML = '<button id="first">Add</button><button id="second"><span>Add</span></button>';
  const second = main.querySelector("span");
  let activated = false;
  second.onclick = () => {
    activated = true;
  };
  await act(() => {
    second.dispatchEvent(new window.MouseEvent("pointerover", { bubbles: true }));
  });
  assert.match(host.textContent, /button · Add/);
  await click(second);
  assert.equal(activated, false);
  assert.equal(recordings.length, 0);
  await press("Speak");
  await act(() => recordings[0].onaudioend());
  await render("/cart?email=secret#private");
  main.innerHTML = '<h2 data-review-id="total">Total</h2><button>Checkout</button>';
  await press("Mark");
  await click(main.firstElementChild);
  await press("Speak");
  await act(() => recordings[1].reply("Move this above Checkout."));
  assert.equal(host.querySelector("button[type=submit]").disabled, true);
  await act(() => recordings[0].reply("Rename this Add to bag"));
  assert.deepEqual(
    [...host.querySelectorAll("input")].map((el) => el.value),
    ["Rename this Add to bag", "Move this above Checkout."],
  );
  assert.deepEqual(exported, []);
  await click(host.querySelector("button[type=submit]"));
  assert.equal(exported.length, 1);
  const [{ navigation, notes }] = exported;
  assert.deepEqual(
    navigation.map((item) => item.route),
    ["/shop", "/cart"],
  );
  assert.deepEqual(
    notes.map(({ click, segment }) => [
      click.route,
      click.role,
      click.label,
      click.locator,
      segment.text,
    ]),
    [
      ["/shop", "button", "Add", "#second", "Rename this Add to bag"],
      ["/cart", "heading", "Total", '[data-review-id="total"]', "Move this above Checkout."],
    ],
  );
  const times = [
    navigation[0].atMs,
    notes[0].click.atMs,
    notes[0].segment.startMs,
    notes[0].segment.endMs,
    navigation[1].atMs,
    notes[1].click.atMs,
    notes[1].segment.startMs,
    notes[1].segment.endMs,
  ];
  assert.ok(times.every(Number.isFinite));
  assert.deepEqual(
    times,
    times.toSorted((a, b) => a - b),
  );
  assert.doesNotMatch(JSON.stringify(exported), /secret|private|token|email/);
});

test("no remote recognition fallback, inert DOM label, retarget a typed note and discard", async (t) => {
  let starts = 0;
  window.SpeechRecognition = class {
    start() {
      starts++;
    }
  };
  const { exported } = await mount(t);
  main.innerHTML = '<a href="/?key=secret">&lt;img src=x&gt;</a><h2>Better</h2>';
  await click(main.querySelector("a"));
  assert.equal(host.querySelector("strong + img, img"), null);
  assert.match(host.textContent, /<img src=x>/);
  await press("Speak");
  assert.equal(starts, 0);
  assert.match(host.textContent, /No local transcript/);
  const input = host.querySelector("input");
  await act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(
      input,
      "Edit this",
    );
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await press("Retarget");
  await click(main.querySelector("h2"));
  assert.match(host.textContent, /Better/);
  assert.equal(input.value, "Edit this");
  await press("Discard");
  assert.deepEqual(exported, []);
  await press("Start review");
  assert.equal(host.querySelector("input"), null);
});

test("private subtrees and fields are excluded, ambiguous IDs get a unique structural fallback", () => {
  main.innerHTML =
    '<form><button>Secret</button></form><input value="Secret"><p contenteditable>Secret</p><div data-review-private><h1>Secret</h1></div><button id="dup">Add</button><button id="dup">Add</button>';
  for (const element of main.querySelectorAll("form button,input,p,h1")) {
    assert.equal(describeTarget(element), null);
  }
  const target = describeTarget(main.lastElementChild);
  assert.equal(document.querySelector(target.locator), main.lastElementChild);
  assert.doesNotMatch(target.locator, /dup/);
  main.innerHTML =
    '<a href="/?token=secret">Cart<span aria-hidden="true">↗</span><textarea>private</textarea><span data-review-private>private</span></a>';
  assert.deepEqual(describeTarget(main.firstElementChild), {
    label: "Cart",
    role: "link",
    locator: "main > a",
  });
});

test("leaving the page aborts the mic and late results cannot fill a new draft", async (t) => {
  const mics = [];
  window.SpeechRecognition = class {
    processLocally = false;
    start() {
      mics.push(this);
    }
    abort() {
      this.aborted = true;
    }
  };
  await mount(t);
  main.innerHTML = "<button>Add</button>";
  await click(main.firstElementChild);
  await press("Speak");
  await act(() => {
    window.dispatchEvent(new window.Event("pagehide"));
  });
  const [mic] = mics;
  assert.equal(mic.aborted, true);
  await press("Discard");
  await press("Start review");
  await click(main.firstElementChild);
  await act(() => mic.onresult({ results: [{ isFinal: true, 0: { transcript: "stale" } }] }));
  assert.equal(host.querySelector("input").value, "");
});

test("a pinned thread survives delayed live results, pause and rejected delivery", async (t) => {
  const sent = [];
  const threads = [
    { id: "A", title: "A", provider: "codex", host: "local" },
    { id: "B", title: "B", provider: "codex", host: "local" },
  ];
  t.mock.method(globalThis, "fetch", async (url, { body, referrerPolicy, credentials }) => {
    const request = JSON.parse(body);
    assert.equal(referrerPolicy, "origin");
    assert.equal(credentials, "omit");
    assert.equal(url, "/__point-review");
    if (request.action === "list")
      return Response.json({
        threads,
        instance: "local",
        project: "site",
        projectId: "site",
        notices: [],
      });
    sent.push(request);
    return Response.json(
      sent.length === 1
        ? { state: "failed", message: "Waiting for an answer." }
        : { state: "queued", message: "Queued in Codex" },
    );
  });
  const recordings = [];
  window.SpeechRecognition = class {
    processLocally = true;
    start() {
      recordings.push(this);
    }
    abort() {}
    reply(transcript, isFinal = true) {
      this.onresult({ results: [{ isFinal, 0: { transcript } }] });
    }
  };
  const { render } = await mount(t, true);
  const select = host.querySelector("select");
  await act(() => {
    select.selectedIndex = 1;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  await press("Use thread");
  main.innerHTML = '<button id="first">Add</button><button id="second">Add</button>';
  await press("Go live");
  await click(main.lastElementChild);
  await press("Speak");
  await act(() => recordings[0].reply("Partial", false));
  await render("/cart");
  await act(() => recordings[0].reply("Rename this"));
  await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].threadId, "B");
  assert.equal(sent[0].review.notes[0].click.route, "/shop");
  assert.equal(sent[0].review.notes[0].click.locator, "#second");
  assert.equal(sent[0].review.notes[0].segment.text, "Rename this");
  assert.match(host.textContent, /Waiting for an answer/);
  assert.equal(host.querySelector("input").matches(":disabled"), false);
  await press("Retry");
  assert.equal(sent.length, 2);
  assert.equal(sent[1].threadId, "B");
  assert.match(host.textContent, /Queued in Codex/);
  await press("Go live");
  await press("Mark");
  await click(main.firstElementChild);
  await press("Speak");
  await press("Pause live");
  await press("Go live");
  await act(() => recordings[1].reply("Held"));
  await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
  assert.equal(sent.length, 2);
  assert.equal(host.querySelector("input").value, "Held");
  await press("Mark");
  await click(main.lastElementChild);
  await press("Speak");
  await act(() => recordings[2].reply("Finalized just before hiding"));
  await act(() => window.dispatchEvent(new window.Event("pagehide")));
  await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
  assert.equal(sent.length, 2);
  assert.match(host.textContent, /Go live/);
});

test("confirm before saving, remember per project, never switch to a missing thread or host", async (t) => {
  window.localStorage.clear();
  const codex = {
    provider: "codex",
    host: "ws://127.0.0.1:4500",
    id: "shared",
    title: "Codex work",
  };
  const claude = { provider: "claude", host: "local-cli", id: "shared", title: "Claude work" };
  let listing = {
    instance: "session",
    project: "site",
    projectId: "project-one",
    threads: [codex, claude],
    notices: [],
  };
  const sends = [];
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    const request = JSON.parse(body);
    if (request.action === "list") return Response.json(listing);
    sends.push(request);
    return Response.json({ state: "failed", message: "Disconnected" });
  });
  await mount(t, true);
  const select = () => host.querySelector("select");
  const selected = () => JSON.parse(select().value);
  assert.equal(selected().provider, "codex");
  assert.match(host.textContent, /Suggested/);
  assert.equal(window.localStorage.length, 0);
  assert.equal(host.querySelector("button[type=submit]"), null);
  await act(() => {
    select().selectedIndex = 1;
    select().dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  assert.equal(window.localStorage.length, 0);
  await press("Use thread");
  assert.match(host.textContent, /Claude Code · Claude work/);
  assert.match(host.textContent, /Go live/);
  assert.equal(window.localStorage.length, 1);
  assert.deepEqual(JSON.parse(window.localStorage.getItem("point-review:project-one")), {
    provider: "claude",
    host: "local-cli",
    id: "shared",
  });
  await press("Close");
  await press("Start review");
  assert.match(host.textContent, /Last choice/);
  assert.equal(selected().provider, "claude");
  await press("Close");
  listing = { ...listing, projectId: "project-two" };
  await press("Start review");
  assert.equal(selected().provider, "codex");
  await press("Use thread");
  await press("Close");
  assert.equal(window.localStorage.length, 2);
  listing = {
    ...listing,
    projectId: "project-one",
    threads: [codex, { ...claude, host: "other" }],
  };
  await press("Start review");
  assert.match(host.textContent, /Last thread unavailable/);
  assert.equal(selected().provider, "codex");
  assert.equal(
    JSON.parse(window.localStorage.getItem("point-review:project-one")).provider,
    "claude",
  );
  listing = { ...listing, threads: [] };
  await press("Refresh");
  assert.equal(select(), null);
  assert.match(host.textContent, /No available threads/);
  await press("Local draft");
  main.innerHTML = "<h1>Products</h1>";
  await click(main.firstElementChild);
  assert.match(host.textContent, /Copy JSON/);
  assert.equal(sends.length, 0);
});

test("no-prop mount is SSR safe, scoped to local development and follows browser routes", async (t) => {
  const { renderToString } = await import("react-dom/server");
  const element = createElement(PointReview);
  assert.equal(renderToString(element), "");
  const root = createRoot(host);
  const original = process.env.NODE_ENV;
  t.after(async () => {
    process.env.NODE_ENV = original;
    dom.reconfigure({ url: "http://localhost/shop" });
    await act(() => root.unmount());
    main.replaceChildren();
  });
  const render = () => act(() => root.render(createElement(PointReview)));
  process.env.NODE_ENV = "production";
  await render();
  assert.equal(host.childElementCount, 0);
  process.env.NODE_ENV = "development";
  dom.reconfigure({ url: "https://example.com/shop" });
  await render();
  assert.equal(host.childElementCount, 0);
  dom.reconfigure({ url: "http://localhost/shop?secret=1" });
  await render();
  assert.match(host.querySelector("style").textContent, /\[data-point-review\]/);
  await press("Start review");
  main.innerHTML = '<button id="buy">Buy</button>';
  await click(main.firstChild);
  await press("Mark");
  window.history.pushState({}, "", "/cart?secret=2#private");
  main.innerHTML = '<h2 id="total">Total</h2>';
  await click(main.firstChild);
  assert.match(host.textContent, /\/shop · button/);
  assert.match(host.textContent, /\/cart · heading/);
  assert.doesNotMatch(host.textContent, /secret/);
});

test("retry of a failed Live note leaves unrelated typed feedback in the draft", async (t) => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const request = JSON.parse(body);
    if (request.action === "list")
      return Response.json({
        threads: [{ id: "test", title: "Test", provider: "codex", host: "local" }],
        projectId: "test",
        project: "site",
        instance: "one",
        notices: [],
      });
    sent.push(request.review.notes.map((n) => n.segment.text));
    return Response.json(
      sent.length === 1 ? { state: "failed", message: "Busy" } : { state: "sent", message: "Sent" },
    );
  });
  window.SpeechRecognition = class {
    processLocally = true;
    start() {
      this.onresult({ results: [{ isFinal: true, 0: { transcript: "Live note" } }] });
    }
    abort() {}
  };
  await mount(t, true);
  await press("Use thread");
  main.innerHTML = '<button id="first">Add</button><button id="second">Buy</button>';
  await click(main.firstElementChild);
  const input = host.querySelector("input");
  await act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(
      input,
      "Draft only",
    );
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await press("Go live");
  await press("Mark");
  await click(main.lastElementChild);
  await press("Speak");
  await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
  await press("Retry");
  assert.deepEqual(sent, [["Live note"], ["Live note"]]);
  assert.equal(host.querySelector("input").value, "Draft only");
});

test("Escape exits picking and clears the highlight without discarding feedback", async (t) => {
  await mount(t);
  main.innerHTML = '<button id="first">Add</button><button id="second">Buy</button>';
  await click(main.firstElementChild);
  await press("Mark");
  await act(() =>
    main.lastElementChild.dispatchEvent(new window.MouseEvent("pointerover", { bubbles: true })),
  );
  assert.ok(host.querySelector("[data-review-highlight]"));
  await act(() =>
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  assert.equal(host.querySelector("[data-review-highlight]"), null);
  await click(main.lastElementChild);
  assert.equal(host.querySelectorAll("input").length, 1);
});

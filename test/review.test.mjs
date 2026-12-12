import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { PointReview } from "../src/index.tsx";
import { anchorFor, describeTarget, liveTarget } from "../src/target.ts";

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
  click(
    [...host.querySelectorAll("button")].find(
      (btn) => btn.textContent.trim() === label || btn.getAttribute("aria-label") === label,
    ),
  );

async function mount(t, harnesses = false, macInput) {
  const root = createRoot(host);
  const exported = [];
  const render = (pathname) =>
    act(() => {
      window.history.pushState({}, "", pathname);
      root.render(
        createElement(PointReview, {
          pathname,
          harnesses,
          macInput,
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
  await press("Start list");
  assert.match(host.textContent, /Claude Code · Claude work/);
  assert.ok(button("Go live"));
  assert.equal(window.localStorage.length, 1);
  assert.deepEqual(JSON.parse(window.localStorage.getItem("point-review:project-one")), {
    provider: "claude",
    host: "local-cli",
    id: "shared",
  });
  await quit();
  await press("Start review");
  assert.match(host.textContent, /Last choice/);
  assert.equal(selected().provider, "claude");
  await quit();
  listing = { ...listing, projectId: "project-two" };
  await press("Start review");
  assert.equal(selected().provider, "codex");
  await press("Start list");
  await quit();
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
  await typeOn(main.firstElementChild, "Title");
  assert.ok(button("Copy JSON"));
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
  await typeOn(main.firstChild, "First");
  window.history.pushState({}, "", "/cart?secret=2#private");
  main.innerHTML = '<h2 id="total">Total</h2>';
  await typeOn(main.firstChild, "Second");
  await press("Details for Buy");
  await press("Details for Total");
  assert.match(host.textContent, /\/shop · button/);
  assert.match(host.textContent, /\/cart · heading/);
  assert.doesNotMatch(host.textContent, /secret/);
});

const button = (label) => host.querySelector('button[aria-label="' + label + '"]');
async function quit() {
  if (button("Close")) return press("Close");
  await press("More options");
  await press("End review");
  if ([...host.querySelectorAll("button")].some((b) => b.textContent === "Discard"))
    await press("Discard");
}
async function point(node) {
  await act(() => {
    node.dispatchEvent(new window.MouseEvent("pointerover", { bubbles: true }));
  });
}
async function fill(field, value) {
  await act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, value);
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
async function typeOn(node, text) {
  await act(() => {
    node.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }),
    );
  });
  const box = host.querySelector("textarea");
  await fill(box, text);
  await act(() => {
    box.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}
function device() {
  const devices = [];
  window.SpeechRecognition = class {
    processLocally = false;
    results = [];
    start() {
      assert.equal(this.processLocally, true);
      assert.equal(this.continuous, true);
      assert.equal(this.interimResults, true);
      devices.push(this);
    }
    abort() {
      this.aborted = true;
    }
    begin() {
      return act(() => {
        this.onspeechstart();
      });
    }
    say(transcript, isFinal = true) {
      const result = { 0: { transcript }, isFinal };
      const index = this.results.length;
      if (isFinal) this.results.push(result);
      return act(() => {
        this.onresult({
          results: isFinal ? this.results : [...this.results, result],
          resultIndex: index,
        });
      });
    }
  };
  return devices;
}
function bridge(
  t,
  reply = () => ({ state: "queued", message: "Queued in Codex" }),
  t3Speech = false,
  transcribe,
) {
  window.localStorage.clear();
  const sends = [];
  t.mock.method(globalThis, "fetch", async (url, { body, referrerPolicy, credentials, signal }) => {
    assert.equal(url, "/__point-review");
    assert.equal(referrerPolicy, "origin");
    assert.equal(credentials, "omit");
    if (body instanceof ArrayBuffer) return transcribe(signal);
    const req = JSON.parse(body);
    if (req.action === "list")
      return Response.json({
        project: "site",
        projectId: "shop",
        instance: "server",
        t3Speech,
        notices: [],
        threads: ["A", "B"].map((id) => ({
          provider: "codex",
          host: "local",
          id,
          title: "Thread " + id,
        })),
      });
    sends.push(req);
    return Response.json(await reply(sends));
  });
  return sends;
}
async function wait(ms = 1900) {
  await act(() => new Promise((resolve) => setTimeout(resolve, ms)));
}
test("one mic tracks successive targets across navigation, preserving the route at speech onset", async (t) => {
  const mics = device();
  const { render, exported } = await mount(t);
  assert.equal(mics.length, 1);
  const [mic] = mics;
  main.innerHTML = '<button id="first">Add</button><button id="second"><span>Add</span></button>';
  const second = main.querySelector("span");
  let activated = false;
  second.onclick = () => {
    activated = true;
  };
  await point(second);
  await mic.begin();
  await mic.say("Rename", false);
  assert.equal(host.querySelectorAll(".pr-note").length, 0);
  await click(second);
  assert.ok(activated);
  await act(() => mic.onspeechend());
  await render("/cart?email=secret#private");
  main.innerHTML = '<h2 data-review-id="total">Total</h2><button>Checkout</button>';
  await point(main.firstElementChild);
  await mic.say("Rename this Add to bag");
  await mic.begin();
  await mic.say("Move this above Checkout.");
  await act(() => mic.onresult({ results: mic.results, resultIndex: 0 }));
  assert.equal(host.querySelectorAll(".pr-note").length, 2);
  assert.doesNotMatch(host.textContent, /\/shop|#second|[0-9]s ·/);
  await press("More options");
  await press("Submit review");
  assert.equal(exported.length, 1);
  const [{ navigation, notes }] = exported;
  assert.deepEqual(
    navigation.map((n) => n.route),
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
  const times = notes.flatMap(({ click, segment }) => [click.atMs, segment.startMs, segment.endMs]);
  assert.deepEqual(
    times,
    times.toSorted((a, b) => a - b),
  );
  assert.doesNotMatch(JSON.stringify(exported), /secret|private|token|email/);
  assert.equal(mics.length, 1);
});
test("unavailable local speech never starts a remote recognizer, supports typing and retargeting", async (t) => {
  let starts = 0;
  window.SpeechRecognition = class {
    start() {
      starts++;
    }
  };
  const { exported } = await mount(t);
  main.innerHTML = '<a href="/?key=secret">&lt;img src=x&gt;</a><h2>Better</h2>';
  assert.match(host.textContent, /Mic unavailable/);
  assert.equal(starts, 0);
  await typeOn(main.querySelector("a"), "Edit this");
  assert.equal(host.querySelector("img"), null);
  assert.match(host.textContent, /<img src=x>/);
  await press("Details for <img src=x>");
  await press("Change target");
  await click(main.querySelector("h2"));
  assert.match(host.textContent, /Better/);
  assert.match(host.textContent, /Edit this/);
  await quit();
  assert.deepEqual(exported, []);
  await press("Start review");
  assert.equal(host.querySelector(".pr-note"), null);
});
test("hovering the review panel clears the idle prompt and keeps microphone status visible", async (t) => {
  const mics = device();
  await mount(t);
  main.innerHTML = '<button id="add">Add</button>';
  const hint = host.querySelector(".pr-hint");
  assert.equal(hint.textContent, "Point and speak");
  assert.equal(hint.dataset.placeholder, "true");
  await point(main.firstChild);
  assert.equal(hint.textContent, "Add");
  assert.equal(hint.dataset.placeholder, "false");
  assert.equal(hint.dataset.target, "true");
  await mics[0].say("Use a longer label");
  const icon = button("Details for Add").querySelector("svg");
  await point(icon);
  assert.equal(hint.textContent, "");
  assert.equal(hint.hasAttribute("title"), false);
  assert.equal(host.querySelector("[data-review-highlight]"), null);
  await press("Pause review");
  assert.equal(hint.textContent, "Paused");
  await press("Resume review");
  assert.equal(hint.textContent, "");
  await act(() => {
    icon.dispatchEvent(new window.MouseEvent("pointerout", { bubbles: true, relatedTarget: main }));
  });
  assert.equal(hint.textContent, "Point and speak");
  assert.equal(hint.dataset.placeholder, "true");
  await point(main.firstChild);
  assert.equal(hint.textContent, "Add");
  assert.equal(hint.dataset.placeholder, "false");
  assert.equal(hint.dataset.target, "true");
});

test("a late or untargeted result never attaches to an unrelated element", async (t) => {
  const mics = device();
  await mount(t);
  main.innerHTML = "<div data-review-private><button>Secret</button></div><h2>Buy</h2>";
  await point(main.querySelector("button"));
  await mics[0].begin();
  await point(main.querySelector("h2"));
  await mics[0].say("Private");
  await mics[0].begin();
  await press("Pause review");
  await press("Resume review");
  assert.ok(mics[0].aborted);
  await mics[0].say("Stale");
  await act(() => window.dispatchEvent(new window.Event("pagehide")));
  assert.ok(mics[1].aborted);
  await mics[1].say("Hidden");
  assert.equal(host.querySelector(".pr-note"), null);
  await quit();
  await press("Start review");
  await mics[0].say("Old draft");
  assert.equal(host.querySelector(".pr-note"), null);
});
test("silence re-arms once, a denial stops capture, unmount cancels the restart", async (t) => {
  const mics = device();
  await mount(t);
  await act(() => mics[0].onerror({ error: "no-speech" }));
  await act(() => mics[0].onend());
  await wait(230);
  assert.equal(mics.length, 2);
  await act(() => mics[1].onerror({ error: "not-allowed" }));
  assert.ok(button("Resume review"));
  await press("Resume review");
  await act(() => mics[2].onend());
  await quit();
  await wait(240);
  assert.equal(mics.length, 3);
});
test("only new final speech goes live to the confirmed thread; pause, delete, hiding and edits cancel pending sends", async (t) => {
  const sent = bridge(t);
  const mics = device();
  const { render } = await mount(t, true);
  assert.equal(mics.length, 0);
  await act(() => {
    const select = host.querySelector("select");
    select.selectedIndex = 1;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  await press("Start live");
  main.innerHTML = '<button id="add">Add</button>';
  await point(main.firstChild);
  await mics[0].say("Remove");
  await press("Remove Add");
  await point(main.firstChild);
  await mics[0].say("Hold");
  await press("Pause review");
  await press("Resume review");
  await point(main.firstChild);
  await mics[1].say("Edit");
  await press("Edit note for Add");
  await fill(host.querySelector("textarea"), "Changed");
  await point(main.firstChild);
  await mics[1].say("Delayed", false);
  await render("/bag");
  await mics[1].say("Final");
  await wait();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].threadId, "B");
  assert.equal(sent[0].review.notes[0].click.route, "/shop");
  assert.equal(sent[0].review.notes[0].segment.text, "Final");
  assert.match(host.textContent, /Queued in Codex/);
  await point(main.firstChild);
  await mics[1].say("Before hiding");
  await act(() => window.dispatchEvent(new window.Event("pagehide")));
  await wait();
  assert.equal(sent.length, 1);
  assert.ok(button("Go live"));
  assert.equal(host.querySelectorAll(".pr-note").length, 3);
});
test("Live retry keeps unrelated text, failed notes remain editable, uncertain writes replay unchanged", async (t) => {
  const sent = bridge(t, (s) =>
    s.length === 1
      ? { state: "failed", message: "Busy" }
      : s.length === 2
        ? { state: "unknown", message: "Check delivery" }
        : { state: "sent", message: "Sent" },
  );
  const mics = device();
  await mount(t, true);
  await press("Start list");
  main.innerHTML = '<button id="first">Add</button><button id="second">Buy</button>';
  await typeOn(main.firstChild, "Draft only");
  await press("Go live");
  await point(main.lastChild);
  await mics[0].say("Live note");
  await wait();
  assert.match(host.textContent, /Busy/);
  await press("Edit note for Buy");
  await fill(host.querySelector("textarea"), "Updated");
  await press("Retry");
  assert.equal(button("Remove Buy").disabled, true);
  await press("Retry");
  assert.equal(sent.length, 3);
  assert.deepEqual(sent[1], sent[2]);
  assert.deepEqual(
    sent.map((s) => s.review.notes.map((n) => n.segment.text)),
    [["Live note"], ["Updated"], ["Updated"]],
  );
  assert.match(host.textContent, /Draft only/);
});
test("Live follows the exact button through reordering, even with duplicate labels", async (t) => {
  const sent = bridge(t);
  const [mic] = await startLive(t);
  main.innerHTML = "<button>Add</button><button>Add</button>";
  const target = main.lastChild;
  await point(target);
  await mic.begin();
  main.prepend(target);
  await mic.say("Increase the padding");
  assert.match(host.textContent, /Sending soon/);
  assert.doesNotMatch(host.textContent, /Confirm target/);
  await wait();
  assert.equal(sent.length, 1);
  const [note] = sent[0].review.notes;
  assert.equal(document.querySelector(note.click.locator), target);
  assert.deepEqual(Object.keys(note).sort(), ["click", "segment"]);
  assert.equal(host.querySelector(".pr-note"), null);
});

async function startLive(t) {
  const devices = device();
  await mount(t, true);
  await press("Start live");
  return devices;
}

test("Live holds a changed target, then automatically sends just the re-picked note", async (t) => {
  const sent = bridge(t);
  const [mic] = await startLive(t);
  main.innerHTML = '<button id="old">Buy</button><button id="other">Save</button>';
  await typeOn(main.lastChild, "Keep this draft");
  await point(main.firstChild);
  await mic.say("Round the corners");
  main.firstChild.textContent = "Delete";
  await wait();
  assert.equal(sent.length, 0);
  assert.ok(button("Send notes").disabled);
  await press("Target changed · Pick again");
  await click(main.lastChild);
  assert.match(host.textContent, /Sending soon/);
  await wait();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].review.notes.length, 1);
  assert.equal(sent[0].review.notes[0].click.locator, "#other");
  assert.equal(sent[0].review.notes[0].segment.text, "Round the corners");
  assert.match(host.textContent, /Keep this draft/);
});

test("only a matching explicit ID survives replacement and private targets are rejected", () => {
  for (const id of ["", ' id="buy"']) {
    main.innerHTML = "<button" + id + ">Buy</button>";
    const original = { ...describeTarget(main.firstChild), route: "/shop", atMs: 10 };
    const anchor = anchorFor(original);
    main.firstChild.replaceWith(main.firstChild.cloneNode(true));
    assert.deepEqual(liveTarget(original, anchor, "/shop"), id ? original : null);
    main.firstChild.setAttribute("data-review-private", "");
    assert.equal(liveTarget(original, anchor, "/shop"), null);
  }
});

test("long lists paginate, search by text and allow deletion without confirming repeated targets", async (t) => {
  const sent = bridge(t);
  const devices = device();
  await mount(t, true);
  await press("Start list");
  main.innerHTML = "<button>Add</button><button>Add</button>";
  await point(main.lastChild);
  for (let i = 0; i < 42; i++) await devices[0].say("Request " + i);
  assert.equal(host.querySelectorAll(".pr-note").length, 30);
  await press("Show older notes");
  assert.equal(host.querySelectorAll(".pr-note").length, 42);
  await fill(host.querySelector("input[type=search]"), "Request 41");
  assert.equal(host.querySelectorAll(".pr-note").length, 1);
  assert.equal(button("Send notes").disabled, false);
  assert.doesNotMatch(host.textContent, /Confirm target/);
  await press("Remove Add");
  assert.match(host.textContent, /No matches/);
  await fill(host.querySelector("input[type=search]"), "");
  assert.equal(host.querySelectorAll(".pr-note").length, 30);
  assert.equal(sent.length, 0);
});
test("shortcuts, escape, collapse and keyboard repositioning keep the draft", async (t) => {
  const mics = device();
  await mount(t);
  main.innerHTML = '<button id="first">Add</button><button id="second">Buy</button>';
  await typeOn(main.firstChild, "Hello");
  const shortcut = (code) =>
    act(() => {
      document.dispatchEvent(
        new window.KeyboardEvent("keydown", { code, altKey: true, shiftKey: true, bubbles: true }),
      );
    });
  await shortcut("KeyM");
  assert.equal(mics[0].aborted, true);
  await shortcut("KeyN");
  await point(main.lastChild);
  assert.ok(host.querySelector("[data-review-highlight]"));
  await act(() => {
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(host.querySelector("[data-review-highlight]"), null);
  await shortcut("KeyP");
  await press("Expand review");
  await act(() => {
    button("Move panel").dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
  });
  assert.equal(host.querySelector(".pr-panel").style.left, "12px");
  assert.match(host.textContent, /Hello/);
});
test("search keeps the editor open as the match changes and submits only the matching note", async (t) => {
  const sent = bridge(t);
  const mics = device();
  await mount(t, true);
  await press("Start list");
  main.innerHTML = '<button id="add">Add</button>';
  await point(main.firstChild);
  for (let i = 0; i < 8; i++) await mics[0].say("Note " + i);
  await fill(host.querySelector("input[type=search]"), "Note 2");
  await press("Edit note for Add");
  await fill(host.querySelector("textarea"), "New wording");
  assert.equal(host.querySelector("textarea").value, "New wording");
  await press("Send notes");
  assert.deepEqual(
    sent.map((s) => s.review.notes.map((n) => n.segment.text)),
    [["New wording"]],
  );
  assert.equal(host.querySelectorAll(".pr-note").length, 7);
});
test("large queues send in size-bounded batches with no dropped or duplicated notes", async (t) => {
  const sent = bridge(t);
  const mics = device();
  await mount(t, true);
  await press("Start list");
  main.innerHTML = '<button id="add">Add</button>';
  await point(main.firstChild);
  const texts = Array.from({ length: 9 }, (_, i) => i + " " + "é".repeat(5000));
  for (const text of texts) await mics[0].say(text);
  await press("Send notes");
  assert.ok(host.querySelector(".pr-note"));
  assert.match(host.textContent, /remaining notes/);
  await press("Send notes");
  assert.ok(sent.every((s) => Buffer.byteLength(JSON.stringify(s)) <= 65536));
  assert.deepEqual(
    sent.flatMap((s) => s.review.notes.map((n) => n.segment.text)),
    texts,
  );
  assert.equal(host.querySelector(".pr-note"), null);
});

for (const [platform, clientHint, modifier, shift, enter] of [
  ["MacIntel", undefined, "⌥ Option", "⇧ Shift", "Return"],
  ["", "macOS", "⌥ Option", "⇧ Shift", "Return"],
  ["iPad", undefined, "⌥ Option", "⇧ Shift", "Return"],
  ["Win32", "Windows", "Alt", "Shift", "Enter"],
  ["Linux x86_64", undefined, "Alt", "Shift", "Enter"],
]) {
  test(
    "shortcut menu and tooltips use the keyboard labels for " + (clientHint || platform),
    async (t) => {
      const browser = window.navigator;
      Object.defineProperties(browser, {
        platform: { value: platform, configurable: true },
        userAgentData: {
          value: clientHint ? { platform: clientHint } : undefined,
          configurable: true,
        },
      });
      t.after(() => {
        delete browser.platform;
        delete browser.userAgentData;
      });
      device();
      await mount(t);
      const chord = [modifier, shift];
      assert.equal(
        button("Pause review").title,
        "Pause review (" + [...chord, "M"].join(" + ") + ")",
      );
      assert.equal(
        button("Type a note").title,
        "Pick a target (" + [...chord, "N"].join(" + ") + ")",
      );
      assert.equal(
        button("Collapse review").title,
        "Collapse review (" + [...chord, "P"].join(" + ") + ")",
      );
      await press("More options");
      await press("Keyboard shortcuts");
      const rows = [...host.querySelectorAll(".pr-shortcuts div")];
      assert.deepEqual(
        rows.slice(0, 6).map((row) => [...row.querySelectorAll("kbd")].map((el) => el.textContent)),
        [
          [...chord, "M"],
          [modifier, "Click"],
          [...chord, "N"],
          [...chord, "P"],
          [enter],
          [shift, enter],
        ],
      );
      await press("Back to review");
      await press("Collapse review");
      await press("Pause review");
      assert.equal(
        button("Resume review").title,
        "Resume review (" + [...chord, "M"].join(" + ") + ")",
      );
    },
  );
}

for (const [platform, modifier, shortcut] of [
  ["MacIntel", "metaKey", "⌘ + Return"],
  ["Win32", "ctrlKey", "Ctrl + Enter"],
  ["Linux", "ctrlKey", "Ctrl + Enter"],
]) {
  test(
    "send directly from the note editor on " + platform + " without stealing app shortcuts",
    async (t) => {
      Object.defineProperty(window.navigator, "platform", { value: platform, configurable: true });
      t.after(() => {
        delete window.navigator.platform;
      });
      const sends = bridge(t);
      await mount(t, true);
      await press("Start list");
      main.innerHTML = '<button id="target">Buy</button><textarea></textarea>';
      await act(() => {
        main.firstChild.dispatchEvent(
          new window.MouseEvent("click", { bubbles: true, altKey: true }),
        );
      });
      const editor = host.querySelector("textarea");
      async function chord(node, extras = {}) {
        const event = new window.KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
          [modifier]: true,
          ...extras,
        });
        await act(() => {
          node.dispatchEvent(event);
        });
        return event.defaultPrevented;
      }
      assert.equal(await chord(editor), false);
      await fill(editor, "Show shipping");
      assert.ok(button("Send notes").title.includes(shortcut));
      assert.equal(await chord(main.lastChild), false);
      for (const extras of [
        { shiftKey: true },
        { repeat: true },
        { isComposing: true },
        { metaKey: true, ctrlKey: true },
        { ctrlKey: modifier === "metaKey", metaKey: modifier === "ctrlKey" },
      ])
        assert.equal(await chord(editor, extras), false);
      assert.equal(sends.length, 0);
      assert.equal(host.querySelector("textarea"), editor);
      assert.equal(await chord(editor), true);
      assert.equal(sends.length, 1);
      assert.equal(sends[0].review.notes[0].segment.text, "Show shipping");
      assert.equal(sends[0].threadId, "A");
      assert.equal(host.querySelector(".pr-note"), null);
    },
  );
}

test("Mic settings switches to keyboard without losing the queue or resuming recording on reopen", async (t) => {
  window.localStorage.clear();
  t.after(() => window.localStorage.clear());
  const devices = device();
  await mount(t);
  main.innerHTML = '<button id="a">Add</button>';
  await typeOn(main.firstChild, "Use a shorter label");
  await press("More options");
  await press("Mic settings");
  assert.match(host.textContent, /Browser · On device/);
  await press("Keyboard");
  assert.ok(devices[0].aborted);
  await press("Back to review");
  assert.match(host.textContent, /Use a shorter label/);
  await quit();
  await press("Start review");
  assert.equal(devices.length, 1);
  await press("More options");
  await press("Mic settings");
  await press("Automatic");
  assert.equal(devices.length, 2);
});

test("on-device browser speech has priority and denied permission never starts a second mic", async (t) => {
  const devices = device();
  window.SpeechRecognition.available = async (options) => {
    assert.deepEqual(options, { processLocally: true, langs: ["en-US"] });
    return "available";
  };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(JSON.parse(options.body).action);
    return Response.json({
      threads: [],
      project: "site",
      projectId: "site",
      instance: "instance",
      notices: [],
      t3Speech: true,
    });
  });
  let secondMic = false;
  globalThis.AudioContext = class {
    constructor() {
      secondMic = true;
    }
  };
  t.after(() => {
    delete globalThis.AudioContext;
  });
  await mount(t, true);
  await act(async () => {
    await press("Local draft");
  });
  assert.equal(devices.length, 1);
  await act(() => devices[0].onerror({ error: "not-allowed" }));
  assert.equal(secondMic, false);
  await press("More options");
  await act(async () => {
    await press("Mic settings");
  });
  assert.match(host.textContent, /Mic access blocked/);
  assert.deepEqual(requests, ["list"]);
});

test("a late browser capability check cannot enable speech after closing a review", async (t) => {
  const devices = device();
  const available = Promise.withResolvers();
  window.SpeechRecognition.available = () => available.promise;
  await mount(t);
  await quit();
  await act(() => available.resolve("available"));
  assert.equal(devices.length, 0);
});

test("the options button stays in place and backing out of subpages preserves the review", async (t) => {
  device();
  await mount(t);
  main.innerHTML = '<h1 id="title">Lamp</h1>';
  await typeOn(main.firstChild, "Keep this draft");
  const trigger = button("More options");
  const glyph = trigger.querySelector("path").getAttribute("d");
  await click(trigger);
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  assert.equal(trigger.querySelector("path").getAttribute("d"), glyph);
  for (const item of ["Mic settings", "Keyboard shortcuts"]) {
    await press(item);
    assert.equal(host.querySelector(".pr-setting-title strong").textContent, item);
    assert.ok(button("Edit note for Lamp"));
    await press("Back to options");
    assert.ok(host.querySelector(".pr-menu"));
  }
  await press("Mic settings");
  const escape = () =>
    act(() => {
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
  await escape();
  assert.ok(host.querySelector(".pr-menu"));
  await escape();
  assert.equal(host.querySelector(".pr-popover"), null);
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.equal(document.activeElement, trigger);
  assert.match(host.textContent, /Keep this draft/);
});

test("a blocked embedded mic offers explicit Mac input and keeps late results out of the queue", async (t) => {
  const sessions = [];
  const devices = device();
  Object.defineProperty(window.navigator, "permissions", {
    configurable: true,
    value: { query: async () => ({ state: "denied" }) },
  });
  t.after(() => {
    delete window.navigator.permissions;
  });
  const sends = bridge(t);
  await mount(t, true, (capture) => {
    const session = { capture, closed: false };
    sessions.push(session);
    return () => {
      session.closed = true;
    };
  });
  await act(async () => {
    await press("Start live");
  });
  assert.equal(sessions.length, 0);
  assert.equal(devices.length, 1);
  await act(() => devices[0].onerror({ error: "not-allowed" }));
  assert.equal(sessions.length, 0);
  await press("Open mic settings");
  assert.equal(host.querySelector(".pr-engine button").textContent.trim(), "Automatic");
  assert.ok(button("About Mac helper"));
  await press("Open Mac helper");
  assert.equal(sessions.length, 1);
  assert.ok(button("Cancel microphone startup"));
  const { capture } = sessions[0];
  await act(() => {
    capture.ready();
  });
  main.innerHTML = '<button id="buy">Buy</button><button id="other">Other</button>';
  await point(main.firstChild);
  let finish;
  await act(() => {
    assert.equal(capture.begin(), true);
    capture.level(0.7);
    finish = capture.end();
  });
  await point(main.lastChild);
  await act(() => finish("Make this wider"));
  assert.ok(button("Details for Buy"));
  await act(() => {
    capture.begin();
    finish = capture.end();
  });
  await press("Pause review");
  assert.equal(sessions[0].closed, true);
  await act(() => {
    finish("Stale");
    capture.ready();
    assert.equal(capture.begin(), false);
  });
  assert.equal(host.querySelectorAll(".pr-note").length, 1);
  assert.ok(button("Resume review"));
  await press("Resume review");
  assert.equal(sessions.length, 2);
  await act(() => {
    sessions[1].capture.failed("mac-denied");
  });
  assert.equal(sessions[1].closed, true);
  assert.match(host.textContent, /System Settings/);
  assert.equal(sends.length, 0);
});

test("Automatic gives T3 a real permission request even if the host preflight says denied", async (t) => {
  bridge(t, undefined, true);
  const devices = device();
  window.SpeechRecognition.available = async () => "unavailable";
  let requests = 0,
    helpers = 0;
  Object.defineProperty(window.navigator, "permissions", {
    configurable: true,
    value: { query: async () => ({ state: "denied" }) },
  });
  Object.defineProperty(window.navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => {
        requests++;
        throw new DOMException("Blocked", "NotAllowedError");
      },
    },
  });
  t.after(() => {
    delete window.navigator.permissions;
    delete window.navigator.mediaDevices;
  });
  await mount(t, true, () => {
    helpers++;
    return () => {};
  });
  await act(async () => {
    await press("Start list");
  });
  assert.equal(devices.length, 0);
  assert.equal(requests, 1);
  assert.equal(helpers, 0);
  assert.match(host.textContent, /Mic blocked/);
  await act(async () => {
    await press("Open mic settings");
  });
  assert.ok(button("About Mac helper"));
  assert.equal(helpers, 0);
});

test("mic help works for unavailable engines and leaves the selected mode alone", async (t) => {
  window.localStorage.setItem("point-review-mic", "manual");
  t.after(() => window.localStorage.clear());
  let starts = 0;
  await mount(t, false, () => {
    starts++;
    return () => {};
  });
  await press("More options");
  await press("Mic settings");
  assert.deepEqual(
    [...host.querySelectorAll(".pr-mic-help")].map((b) => b.getAttribute("aria-label")),
    ["About Automatic", "About T3 · Parakeet", "About Browser · On device", "About Keyboard"],
  );
  const help = button("About T3 · Parakeet");
  await act(() => help.focus());
  assert.match(host.querySelector('[role="tooltip"]').textContent, /Parakeet model/);
  assert.equal(help.getAttribute("aria-describedby"), host.querySelector('[role="tooltip"]').id);
  await act(() => {
    help.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  });
  assert.equal(host.querySelector('[role="tooltip"]'), null);
  await press("About Automatic");
  assert.match(host.querySelector('[role="tooltip"]').textContent, /on-device/);
  assert.equal(host.querySelector(".pr-engine [aria-pressed=true]").textContent, "Keyboard");
  assert.equal(button("About Mac helper"), null);
  assert.equal(starts, 0);
});

async function escapeKey(node = document, extras = {}) {
  const event = new window.KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
    ...extras,
  });
  await act(() => {
    node.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

async function pointAt(node, x, y) {
  await act(() => {
    node.dispatchEvent(
      new window.MouseEvent("pointermove", {
        bubbles: true,
        clientX: x,
        clientY: y,
      }),
    );
  });
}

test("Live pins the speech onset and gives page areas extra time without delaying a button", async (t) => {
  const sent = bridge(t);
  const [mic] = await startLive(t);
  main.innerHTML = '<div id="root"><canvas></canvas></div><button>Buy</button>';
  const canvas = main.querySelector("canvas");
  await pointAt(canvas, 17, 66);
  await pointAt(canvas, 115, 123);
  const pin = host.querySelector('[data-review-highlight="point"]');
  assert.equal(pin.style.left, "115px");
  assert.equal(pin.style.top, "123px");
  assert.equal(pin.querySelector(".pr-wave"), null);
  await mic.begin();
  assert.equal(pin.dataset.listening, "true");
  assert.equal(pin.querySelectorAll(".pr-wave i").length, 5);
  await pointAt(canvas, 812, 500);
  assert.equal(host.querySelector('[data-review-highlight="point"]').style.left, "115px");
  await mic.say("Add more space here");
  assert.equal(pin.dataset.listening, "false");
  assert.equal(pin.querySelector(".pr-wave"), null);
  assert.equal(pin.style.left, "812px");
  const bar = host.querySelector(".pr-buffer > span");
  assert.equal(bar.style.animationDuration, "6000ms");
  assert.equal(host.querySelector(".pr-note kbd").textContent, "Esc");
  assert.doesNotMatch(host.textContent, /Esc to cancel|Auto-send|seconds/);
  await press("Collapse review");
  await wait(100);
  await press("Expand review");
  const resumed = host.querySelector(".pr-buffer > span");
  assert.ok(parseFloat(resumed.style.animationDelay) <= -90);
  await point(main.lastChild);
  await mic.say("Lighten the button");
  assert.equal(host.querySelector(".pr-note kbd"), null);
  assert.equal(host.querySelector(".pr-buffer > span"), resumed);
  await wait();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].review.notes[0].click.label, "Buy");
  assert.match(host.textContent, /Add more space here/);
  assert.equal(host.querySelector(".pr-note kbd").textContent, "Esc");
  await wait(4250);
  assert.equal(sent.length, 2);
  const { click } = sent[1].review.notes[0];
  assert.equal(click.role, "point");
  assert.equal(click.route, "/shop");
  assert.equal(click.label, "Top left");
  assert.equal(click.locator, "Point (115, 123) in 1024 × 768 viewport, scroll (0, 0) CSS px");
});

test("Escape backs out one layer at a time and cancels delayed drafts without sending", async (t) => {
  const sent = bridge(t);
  const [mic] = await startLive(t);
  main.innerHTML = "<div></div><input>";
  await pointAt(main.firstChild, 210, 170);
  for (const text of ["First", "Second", "Third"]) await mic.say(text);
  assert.equal(await escapeKey(main.lastChild), false);
  assert.equal(await escapeKey(document, { repeat: true }), false);
  await press("More options");
  await escapeKey();
  assert.equal(host.querySelectorAll(".pr-note").length, 3);
  assert.equal(host.querySelectorAll(".pr-note kbd").length, 1);
  await escapeKey();
  assert.doesNotMatch(host.textContent, /Third/);
  assert.equal(document.activeElement.textContent, "Second");
  assert.equal(
    host.querySelector(".pr-note kbd").closest(".pr-note"),
    document.activeElement.closest(".pr-note"),
  );
  assert.equal(host.querySelectorAll(".pr-buffer").length, 2);
  await escapeKey(document.activeElement);
  assert.equal(document.activeElement.textContent, "First");
  assert.doesNotMatch(host.textContent, /Second/);
  assert.match(host.textContent, /First/);
  await escapeKey();
  assert.equal(host.querySelector(".pr-note"), null);
  assert.equal(await escapeKey(), false);
  await pointAt(main.firstChild, 300, 150);
  await mic.say("Partial", false);
  await escapeKey();
  await mic.say("Late final result");
  assert.equal(host.querySelector(".pr-note"), null);
  await wait(6100);
  assert.equal(sent.length, 0);
});

test("point fallback excludes private and editable surfaces and works for typing while paused", async (t) => {
  const [mic] = await startLocal(t);
  main.innerHTML =
    "<form><div></div></form><textarea></textarea><div data-review-private><canvas></canvas></div><div contenteditable>Editable</div><span></span>";
  for (const node of main.querySelectorAll("form div,textarea,canvas,[contenteditable]")) {
    await pointAt(node, 70, 160);
    assert.equal(host.querySelector("[data-review-highlight]"), null);
    await mic.say("Do not capture");
  }
  assert.equal(host.querySelector(".pr-note"), null);
  await press("Pause review");
  await pointAt(main.lastChild, 10, 20);
  assert.equal(host.querySelector("[data-review-highlight]"), null);
  await typeOn(main.lastChild, "Keep this one");
  assert.ok(button("Details for Top left"));
  await act(() => {
    main.lastChild.dispatchEvent(new window.MouseEvent("click", { bubbles: true, altKey: true }));
  });
  const editor = host.querySelector("textarea");
  await fill(editor, "Cancel just this one");
  await escapeKey(editor);
  assert.equal(host.querySelectorAll(".pr-note").length, 1);
  assert.equal(document.activeElement, button("Edit note for Top left"));
  assert.match(host.textContent, /Keep this one/);
  assert.ok(button("Resume review"));
  await escapeKey();
  assert.equal(host.querySelector(".pr-note"), null);
});

async function startLocal(t) {
  window.localStorage.clear();
  const devices = device();
  await mount(t);
  return devices;
}

test("T3 pause reuses the muted stream, rejects stale audio and releases on request and tab hide", async (t) => {
  const requests = [];
  const tracks = [];
  const nodes = [];
  const sends = bridge(t, undefined, true, (signal) => {
    const { promise, resolve } = Promise.withResolvers();
    requests.push({ signal, resolve: (text) => resolve(Response.json({ text })) });
    return promise;
  });
  Object.defineProperty(window.navigator, "mediaDevices", {
    configurable: true,
    value: {
      async getUserMedia() {
        const track = {
          enabled: true,
          stopped: false,
          stop() {
            this.stopped = true;
          },
        };
        tracks.push(track);
        return { getAudioTracks: () => [track], getTracks: () => [track] };
      },
    },
  });
  globalThis.AudioContext = class {
    audioWorklet = { addModule: async () => {} };
    async resume() {}
    async close() {}
    createMediaStreamSource() {
      return { connect: (node) => node };
    }
  };
  globalThis.AudioWorkletNode = class {
    port = {
      postMessage: (value) => {
        this.generation = value;
      },
    };
    constructor() {
      nodes.push(this);
    }
    connect() {}
    disconnect() {}
  };
  t.after(() => {
    delete globalThis.AudioContext;
    delete globalThis.AudioWorkletNode;
    delete window.navigator.mediaDevices;
  });
  function frames(power, count, generation) {
    const block = new Float32Array(512).fill(power);
    for (let i = 0; i < count; ++i) nodes.at(-1).port.onmessage({ data: { generation, block } });
  }
  async function speak(generation) {
    await act(async () => {
      frames(0.1, 8, generation);
      frames(0, 23, generation);
    });
  }
  await mount(t, true);
  await act(async () => {
    await press("Start live");
  });
  main.innerHTML = "<button>Buy</button>";
  await act(() => frames(0, 1, 0));
  await point(main.firstChild);
  await act(() => frames(0.1, 8, 0));
  await escapeKey();
  await act(async () => {
    frames(0, 23, 0);
  });
  assert.equal(requests.length, 0);
  await speak(0);
  assert.equal(requests.length, 1);
  await press("Pause review");
  assert.equal(tracks[0].enabled, false);
  assert.equal(tracks[0].stopped, false);
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(nodes[0].generation, null);
  await point(main.firstChild);
  assert.equal(host.querySelector("[data-review-highlight]"), null);
  await speak(0);
  await typeOn(main.firstChild, "Typed while paused");
  await press("Resume review");
  assert.equal(tracks.length, 1);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].generation, 1);
  assert.equal(tracks[0].enabled, true);
  assert.equal(host.querySelector("[data-review-highlight]"), null);
  await point(main.firstChild);
  await act(async () => requests[0].resolve("Stale transcript"));
  await speak(0);
  assert.equal(requests.length, 1);
  await speak(1);
  await escapeKey();
  await act(async () => requests[1].resolve("Cancelled transcript"));
  assert.doesNotMatch(host.textContent, /Stale|Cancelled/);
  assert.match(host.textContent, /Typed while paused/);
  await speak(1);
  await act(async () => requests[2].resolve("New speech"));
  await wait();
  assert.equal(sends.length, 1);
  assert.equal(sends[0].review.notes[0].segment.text, "New speech");
  assert.match(host.textContent, /Typed while paused/);
  await press("Pause review");
  await press("More options");
  await press("Mic settings");
  await press("Turn off microphone");
  assert.equal(tracks[0].stopped, true);
  await press("Back to review");
  await act(async () => {
    await press("Resume review");
  });
  assert.equal(tracks.length, 2);
  await act(() => frames(0, 1, 0));
  await press("Pause review");
  await act(() => window.dispatchEvent(new window.Event("pagehide")));
  assert.equal(tracks[1].stopped, true);
  assert.ok(button("Go live"));
});

test("Escape moves from an ordinary note to the next open editor, then back to a note", async (t) => {
  const [mic] = await startLocal(t);
  main.innerHTML = "<button>First</button><button>Empty draft</button><button>Last</button>";
  const [first, empty, last] = main.children;
  await typeOn(first, "Oldest");
  await act(() => {
    empty.dispatchEvent(new window.MouseEvent("click", { bubbles: true, altKey: true }));
  });
  const editor = host.querySelector("textarea");
  await act(() => editor.blur());
  await point(last);
  await mic.say("Second newest");
  await mic.say("Newest");
  const scrolled = [];
  Object.defineProperty(window.Element.prototype, "scrollIntoView", {
    configurable: true,
    value(options) {
      scrolled.push([this, options.block]);
    },
  });
  t.after(() => {
    delete window.Element.prototype.scrollIntoView;
  });
  await escapeKey();
  assert.equal(document.activeElement.textContent, "Second newest");
  assert.equal(document.activeElement.className, "pr-text");
  await escapeKey(document.activeElement);
  assert.equal(document.activeElement, editor);
  assert.deepEqual(scrolled[1], [editor.closest(".pr-note"), "nearest"]);
  await fill(editor, "Ready to type");
  assert.equal(document.activeElement, editor);
  await escapeKey(editor);
  assert.equal(document.activeElement, button("Edit note for First"));
  assert.equal(scrolled.length, 3);
  await escapeKey(document.activeElement);
  assert.equal(host.querySelector(".pr-note"), null);
  assert.equal(document.activeElement, document.body);
});

test("Escape clears the search or picker before focusing the first eligible note", async (t) => {
  const [mic] = await startLocal(t);
  main.innerHTML = "<button>Buy</button>";
  await point(main.firstChild);
  for (let i = 0; i < 8; i++) await mic.say("Request " + i);
  const search = host.querySelector('input[type="search"]');
  await act(() => search.focus());
  await fill(search, "Request 1");
  await escapeKey(search);
  assert.equal(document.activeElement.textContent, "Request 7");
  assert.equal(host.querySelectorAll(".pr-note").length, 8);
  await press("Type a note");
  await escapeKey();
  assert.equal(document.activeElement.textContent, "Request 7");
  await press("Details for Buy");
  await escapeKey(button("Details for Buy"));
  assert.equal(host.querySelector(".pr-detail"), null);
  assert.equal(document.activeElement.textContent, "Request 7");
});

test("the thread picker keeps both modes without the extra mic and delivery lines", async (t) => {
  bridge(t, undefined, true);
  await mount(t, true);
  const picker = host.querySelector(".pr-picker");
  assert.match(picker.textContent, /Start list/);
  assert.match(picker.textContent, /Start live/);
  assert.doesNotMatch(
    picker.textContent,
    /Live sends spoken notes|List waits for you|Mic on at start|On-device speech or local T3/,
  );
});

for (const [platform, primary, layout, pick, send] of [
  ["MacIntel", "Meta", "mac", "⌥⇧N", "⌘↵"],
  ["Win32", "Control", "pc", "Alt⇧N", "Ctrl↵"],
]) {
  test(
    "holding a modifier shows shortcuts without replacing controls or stealing input on " +
      platform,
    async (t) => {
      Object.defineProperty(window.navigator, "platform", { value: platform, configurable: true });
      t.after(() => {
        delete window.navigator.platform;
      });
      const sent = bridge(t);
      const [mic] = await startLive(t);
      await press("Switch to list");
      main.innerHTML = "<button>Buy</button>";
      await typeOn(main.firstChild, "Make this bigger");
      const panel = host.querySelector(".pr-panel");
      const buttons = [...host.querySelectorAll("button")];
      const hint = panel.querySelector(".pr-hint");
      const issue = async (type, key, extra = {}) => {
        const event = new window.KeyboardEvent(type, {
          key,
          bubbles: true,
          cancelable: true,
          ...extra,
        });
        await act(() => {
          document.activeElement.dispatchEvent(event);
        });
        assert.equal(event.defaultPrevented, false);
      };
      const primaryFlag = primary === "Meta" ? { metaKey: true } : { ctrlKey: true };
      const hidden = () => assert.equal(panel.hasAttribute("data-shortcuts"), false);
      hidden();
      await issue("keydown", "Alt", { altKey: true });
      await issue("keyup", "Alt");
      await wait(170);
      hidden();
      await issue("keydown", "Alt", { altKey: true });
      await wait(175);
      assert.equal(panel.dataset.shortcuts, layout);
      assert.equal(button("Type a note").dataset.shortcut, pick);
      assert.equal(button("Pause review").dataset.shortcut, pick.replace(/N$/, "M"));
      assert.equal(button("Collapse review").dataset.shortcut, pick.replace(/N$/, "P"));
      assert.equal(button("Send notes").dataset.shortcut, send);
      assert.equal(button("Remove Buy").dataset.shortcut, "Esc");
      assert.ok(buttons.every((b, i) => panel.querySelectorAll("button")[i] === b));
      assert.equal(panel.querySelector(".pr-hint"), hint);
      await issue("keydown", primary, { altKey: true, ...primaryFlag });
      await issue("keyup", "Alt", primaryFlag);
      assert.equal(panel.dataset.shortcuts, layout);
      await issue("keyup", primary);
      hidden();
      await press("Edit note for Buy");
      const editor = host.querySelector("textarea");
      editor.setSelectionRange(3, 7);
      await issue("keydown", primary, primaryFlag);
      await wait(170);
      assert.equal(panel.dataset.shortcuts, layout);
      assert.equal(document.activeElement, editor);
      assert.deepEqual([editor.selectionStart, editor.selectionEnd], [3, 7]);
      await act(() => window.dispatchEvent(new window.Event("blur")));
      hidden();
      await issue("keydown", primary, primaryFlag);
      await act(() => window.dispatchEvent(new window.Event("blur")));
      await wait(170);
      hidden();
      assert.ok(!mic.aborted);
      assert.equal(sent.length, 0);
    },
  );
}

for (const control of ["Details for", "Remove", "Edit note for"]) {
  test(
    "Escape follows keyboard focus on " + control + " and continues from the same position",
    async (t) => {
      const [mic] = await startLocal(t);
      main.innerHTML =
        "<button>One</button><button>Two</button><button>Three</button><button>Four</button>";
      for (const item of main.children) {
        await point(item);
        await mic.say("Draft " + item.textContent);
      }
      const target = button(control + " Three");
      await act(() => target.focus());
      assert.equal(document.activeElement, target);
      assert.equal(await escapeKey(target), true);
      assert.ok(!button("Remove Three"));
      assert.ok(button("Remove Four"));
      assert.equal(document.activeElement, button("Edit note for Two"));
      await escapeKey(document.activeElement);
      assert.equal(document.activeElement, button("Edit note for One"));
      await escapeKey(document.activeElement);
      assert.equal(document.activeElement, button("Edit note for Four"));
      assert.equal(host.querySelectorAll(".pr-note").length, 1);
    },
  );
}

test("the Esc badge follows focus without restarting a pin timer or cancelling its neighbor", async (t) => {
  const sends = bridge(t);
  const [mic] = await startLive(t);
  main.innerHTML = "<canvas></canvas>";
  for (const [y, text] of [
    [30, "First"],
    [310, "Second"],
    [710, "Third"],
  ]) {
    await pointAt(main.firstChild, 60, y);
    await mic.say(text);
  }
  const rows = [...host.querySelectorAll(".pr-note")];
  const bars = rows.map((r) => r.querySelector(".pr-buffer > span"));
  const delays = bars.map((b) => b.style.animationDelay);
  for (const i of [1, 2, 0, 1]) {
    for (const selector of [".pr-label", ".pr-remove", ".pr-text"]) {
      await act(() => rows[i].querySelector(selector).focus());
      assert.equal(host.querySelectorAll(".pr-note kbd").length, 1);
      assert.ok(host.querySelector(".pr-note kbd").closest(".pr-note") === rows[i]);
      assert.equal(rows[i].querySelector(".pr-remove").getAttribute("aria-keyshortcuts"), "Escape");
      assert.ok(
        rows.every(
          (r, j) =>
            r.querySelector(".pr-buffer > span") === bars[j] &&
            bars[j].style.animationDelay === delays[j],
        ),
      );
    }
  }
  await escapeKey(document.activeElement);
  assert.equal(rows[1].isConnected, false);
  assert.equal(document.activeElement, rows[2].querySelector(".pr-text"));
  assert.equal(host.querySelector(".pr-note kbd").closest(".pr-note"), rows[2]);
  assert.equal(sends.length, 0);
});

test("Escape on a locked title never discards another draft", async (t) => {
  bridge(t, () => ({ state: "unknown", message: "No receipt" }));
  const [mic] = await startLive(t);
  main.innerHTML = "<button>Held</button><button>Sent</button>";
  await typeOn(main.firstChild, "Keep this");
  await point(main.lastChild);
  await mic.say("In flight");
  await wait();
  assert.ok(button("Remove Sent").disabled);
  const label = button("Details for Sent");
  await act(() => label.focus());
  await escapeKey(label);
  assert.equal(host.querySelectorAll(".pr-note").length, 2);
  assert.match(host.textContent, /Keep this/);
});

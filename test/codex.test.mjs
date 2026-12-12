import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { codexProvider } from "../codex.mjs";
import { createReviewBridge, reviewHandler } from "../bridge.mjs";

const cwd = "/workspace/site";
const A = randomUUID(),
  B = randomUUID(),
  other = randomUUID();
const click = { atMs: 20, route: "/shop", label: "Add", role: "button", locator: "#second" };
const segment = { startMs: 30, endMs: 60, text: "Rename this Add to bag" };
const review = {
  version: 1,
  navigation: [{ route: "/shop", atMs: 0 }],
  notes: [{ click, segment }],
};

async function fixture() {
  const calls = [];
  const thread = {
    cwd,
    canAcceptDirectInput: true,
    status: { type: "idle" },
    parentThreadId: null,
    environments: [{ environmentId: "local", cwd }],
  };
  const behavior = { loseReply: false, unsupported: false };
  const write = [];
  const rpc = async (method, params) => {
    calls.push(method);
    const id = params.threadId;
    switch (method) {
      case "thread/loaded/list":
        return { data: [A, B, other], nextCursor: null };
      case "thread/read":
        return {
          thread: { ...thread, id, name: "Title", cwd: id === other ? "/another" : thread.cwd },
        };
      case "thread/queue/list":
        return behavior.unsupported
          ? {}
          : { data: thread.status?.type === "active" ? write.slice() : [], nextCursor: null };
      case "thread/queue/add": {
        const ack = {
          id: randomUUID(),
          input: params.input,
          clientUserMessageId: params.clientUserMessageId,
        };
        write.push({ ...ack, threadId: id });
        if (behavior.loseReply) throw new Error("connection dropped");
        return { queuedSubmission: ack };
      }
      default:
        throw new Error("unexpected operation");
    }
  };
  const dispatch = createReviewBridge(cwd, [codexProvider(cwd, (fn) => fn(rpc))]);
  const listing = await dispatch({ action: "list" });
  assert.deepEqual(
    listing.threads.map((t) => t.id),
    [A, B],
  );
  const body = {
    action: "send",
    instance: listing.instance,
    provider: "codex",
    host: "ws://127.0.0.1:4500",
    threadId: B,
    requestId: randomUUID(),
    review,
  };
  return { dispatch, thread, body, calls, write, behavior };
}

test("only the selected project thread gets a message and concurrent retries coalesce", async () => {
  const { dispatch, body, calls, write } = await fixture();
  const [first, second] = await Promise.all([dispatch(body), dispatch(body)]);
  assert.equal(first.state, "sent");
  assert.deepEqual(first, second);
  assert.equal((await dispatch(body)).state, "sent");
  assert.equal((await dispatch({ ...body, threadId: A })).state, "failed");
  assert.equal(write.length, 1);
  assert.equal(write[0].threadId, B);
  assert.equal(write[0].clientUserMessageId, body.requestId);
  assert.deepEqual(JSON.parse(write[0].input[0].text.split("\n").at(-1)), review);
  assert.equal(calls.includes("turn/start") || calls.includes("turn/steer"), false);
});

test("hold approvals, questions, unknown status, missing capability or changed project before any write", async () => {
  const { dispatch, body, thread, write, behavior } = await fixture();
  for (const status of [
    { type: "idle", activeFlags: ["waitingOnApproval"] },
    { type: "active", activeFlags: ["waitingOnApproval"] },
    { type: "active", activeFlags: ["waitingOnUserInput"] },
    { type: "active", activeFlags: ["futureFlag"] },
    { type: "active" },
    undefined,
    { type: "notLoaded" },
    { type: "systemError" },
  ]) {
    thread.status = status;
    assert.equal((await dispatch(body)).state, "failed");
  }
  thread.status = { type: "idle" };
  thread.canAcceptDirectInput = false;
  assert.equal((await dispatch(body)).state, "failed");
  thread.canAcceptDirectInput = true;
  thread.cwd = "/moved";
  assert.equal((await dispatch(body)).state, "failed");
  thread.cwd = cwd;
  behavior.unsupported = true;
  assert.match((await dispatch(body)).message, /Unsupported/);
  behavior.unsupported = false;
  assert.equal(write.length, 0);
  thread.status = { type: "active", activeFlags: [] };
  assert.equal((await dispatch(body)).state, "queued");
  assert.equal(write.length, 1);
});

test("a lost Codex acknowledgement stays uncertain across retries and bridge restarts", async () => {
  const { dispatch, body, write, behavior } = await fixture();
  behavior.loseReply = true;
  assert.equal((await dispatch(body)).state, "unknown");
  assert.equal((await dispatch(body)).state, "unknown");
  assert.equal(write.length, 1);
  const restart = await fixture();
  assert.equal((await restart.dispatch(body)).state, "unknown");
  assert.equal(restart.write.length, 0);
});

test("unlisted threads, empty notes, unbound targets and URL parameters cannot be sent", async () => {
  const { dispatch, body, write } = await fixture();
  assert.equal((await dispatch({ ...body, threadId: other })).state, "failed");
  for (const notes of [
    [],
    [{ click, segment: { ...segment, text: " " } }],
    [{ click: { ...click, locator: "" }, segment }],
    [{ click: { ...click, route: "/x?secret" }, segment }],
  ]) {
    assert.equal((await dispatch({ ...body, review: { ...review, notes } })).state, "failed");
  }
  assert.equal(write.length, 0);
});

test("bridge denies cross-origin, forwarded host and plain HTML form requests", async () => {
  const handler = reviewHandler(3000);
  const headers = {
    host: "127.0.0.1:3000",
    origin: "http://127.0.0.1:3000",
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
    "x-point-review": "1",
  };
  for (const patch of [
    null,
    { host: "elsewhere:3000" },
    { "x-forwarded-host": "elsewhere:3000" },
    { forwarded: "host=localhost:3000" },
    { "x-forwarded-for": "127.0.0.1" },
    { origin: "https://other.example" },
    { "sec-fetch-site": "cross-site" },
    { "content-type": "text/plain" },
    { "x-point-review": undefined },
  ]) {
    let status;
    await handler(
      {
        method: "POST",
        socket: { remoteAddress: patch ? "127.0.0.1" : "192.0.2.1" },
        headers: { ...headers, ...patch },
      },
      {
        writeHead(code) {
          status = code;
          return this;
        },
        end() {},
      },
    );
    assert.equal(status, 403);
  }
});

test("the HTTP bridge refuses production registration", () => {
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    assert.throws(() => reviewHandler(3000), /development only/);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

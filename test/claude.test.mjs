import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { claudeProvider } from "../claude.mjs";
import { createReviewBridge } from "../bridge.mjs";

const cwd = "/one/site";
const id = randomUUID();
const done = {
  sessionId: id,
  kind: "background",
  cwd,
  id: "abc12345",
  name: "Project",
  state: "done",
  startedAt: 500,
};
const review = {
  version: 1,
  navigation: [{ route: "/shop", atMs: 0 }],
  notes: [
    {
      click: { role: "button", label: "$(unsafe)", locator: "#second", route: "/shop", atMs: 30 },
      segment: { text: "! rm\n/approve", startMs: 35, endMs: 40 },
    },
  ],
};
function fixture() {
  const writes = [];
  const control = { rows: [done], result: id, version: "2.1.341 (Claude Code)" };
  const run = async (dir, args, stdin) => {
    assert.equal(dir, cwd);
    if (args[0] === "--version") return control.version;
    if (args[0] === "agents") {
      assert.deepEqual(args, ["agents", "--json", "--all"]);
      return JSON.stringify(control.rows);
    }
    writes.push({ args, stdin });
    await control.wait;
    return JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      session_id: control.result,
    });
  };
  const adapter = claudeProvider(cwd, run, async () => new Map([[id, 4000]]));
  return { writes, control, adapter };
}

test("merge recent eligible sessions across providers by exact project, with identical UUIDs", async () => {
  const { control, writes, adapter } = fixture();
  control.rows.push(
    { ...done, sessionId: randomUUID(), cwd: "/two/site" },
    { ...done, sessionId: randomUUID(), state: "blocked", startedAt: 9000 },
  );
  const codex = {
    provider: "codex",
    host: "ws://127.0.0.1:4500",
    list: async () => [{ id, title: "Codex", activity: 3500 }],
    send: async () => assert.fail("wrong destination"),
  };
  const bridge = createReviewBridge(cwd, [codex, adapter]);
  const { instance, threads, projectId } = await bridge({ action: "list" });
  assert.notEqual(
    projectId,
    (await createReviewBridge("/two/site", [])({ action: "list" })).projectId,
  );
  assert.deepEqual(
    threads.map((t) => [t.provider, !!t.blocked]),
    [
      ["claude", false],
      ["codex", false],
      ["claude", true],
    ],
  );
  const body = {
    instance,
    action: "send",
    provider: "claude",
    host: "local-cli",
    threadId: id,
    requestId: randomUUID(),
    review,
  };
  assert.equal((await bridge({ ...body, host: codex.host })).state, "failed");
  for (let attempt = 0; attempt < 2; attempt++) assert.equal((await bridge(body)).state, "sent");
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].args, [
    "-p",
    "--resume",
    id,
    "--output-format",
    "json",
    "--tools",
    "",
    "--strict-mcp-config",
    "--disable-slash-commands",
  ]);
  assert.deepEqual(JSON.parse(writes[0].stdin.split("\n").at(-1)), review);
});

test("hold live, ambiguous, blocked, missing and moved Claude sessions on each dispatch", async () => {
  const { adapter, writes, control } = fixture();
  for (const rows of [
    [],
    [done, done],
    [{ ...done, cwd: "/other" }],
    ...[
      { kind: "interactive" },
      { status: "idle" },
      { pid: 33 },
      { state: "working" },
      { status: "busy" },
      { state: "failed" },
      { state: "stopped" },
      { waitingFor: "permission prompt" },
      { state: "blocked" },
      { status: "waiting" },
      { waitingFor: "input needed" },
      { state: "unknown" },
    ].map((patch) => [{ ...done, ...patch }]),
  ]) {
    control.rows = rows;
    assert.equal((await adapter.send({ threadId: id, text: "note" })).state, "failed");
  }
  control.rows = [done];
  control.version = "2.1.100 (Claude Code)";
  await assert.rejects(adapter.list);
  assert.equal(writes.length, 0);
});

test("a different result UUID is never success and concurrent writers are excluded", async () => {
  const { adapter, writes, control } = fixture();
  const { promise, resolve } = Promise.withResolvers();
  control.wait = promise;
  control.result = randomUUID();
  const request = { threadId: id, text: "note" };
  const first = adapter.send(request);
  const second = adapter.send(request);
  const held = await Promise.race([first, second]);
  resolve();
  assert.equal(held.state, "failed");
  assert.match(held.message, /locked/);
  assert.deepEqual((await Promise.all([first, second])).map((r) => r.state).sort(), [
    "failed",
    "unknown",
  ]);
  assert.equal(writes.length, 1);
});

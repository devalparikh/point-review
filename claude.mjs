// Claude Code exposes live state through agents --json. Only resume a finished,
// dormant job. --bg can fork, and a redirected CLI cannot attach to a live job.
import { execFile } from "node:child_process";
import { open, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const failed = (message) => ({ state: "failed", message });
const unknown = {
  state: "unknown",
  message: "Claude Code delivery unconfirmed. Check the session before sending again.",
};

// Use the installed CLI and its existing login. Never forward the development server's
// secrets or search npm's project-local executables for the CLI.
function cliEnvironment() {
  const env = {};
  for (const name of [
    "HOME",
    "USER",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "SystemRoot",
    "TMPDIR",
    "TEMP",
    "TMP",
    "LANG",
    "LC_ALL",
    "CLAUDE_CONFIG_DIR",
    "XDG_CONFIG_HOME",
    "HTTPS_PROXY",
    "HTTP_PROXY",
    "NO_PROXY",
    "NODE_EXTRA_CA_CERTS",
  ]) {
    if (process.env[name]) env[name] = process.env[name];
  }
  env.PATH = (process.env.PATH ?? "")
    .split(delimiter)
    .filter((path) => isAbsolute(path) && !/[\\/]node_modules[\\/]\.bin[\\/]?$/i.test(path))
    .join(delimiter);
  return env;
}

function runCli(cwd, args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "claude",
      args,
      {
        cwd,
        shell: false,
        env: cliEnvironment(),
        timeout: input ? 120000 : 4000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

async function modificationTimes(cwd) {
  try {
    const { listSessions } = await import("@anthropic-ai/claude-agent-sdk");
    const sessions = await listSessions({ dir: cwd, includeWorktrees: false });
    return new Map(
      sessions.filter((s) => !s.cwd || s.cwd === cwd).map((s) => [s.sessionId, s.lastModified]),
    );
  } catch {
    // The optional SDK provides lastModified. The CLI only guarantees startedAt.
    return new Map();
  }
}

function blocked(row, all) {
  if (all.filter((other) => other.sessionId === row.sessionId).length !== 1)
    return "Multiple owners";
  if (row.kind !== "background") return "Interactive session";
  if (row.waitingFor || row.status === "waiting" || row.state === "blocked")
    return "Needs input or approval";
  if (row.state !== "done") return "Not finished";
  if (row.pid != null || row.status != null) return "Still open in Claude";
  if (!row.id || !Number.isFinite(row.startedAt)) return "Unverified session";
  return null;
}

export function claudeProvider(cwd, run = runCli, times = modificationTimes) {
  const unavailable = "Claude Code unavailable. Check claude agents --json --all.";
  async function roster() {
    const version = await run(cwd, ["--version"]);
    const match = /^(\d+)\.(\d+)\.(\d+) \(Claude Code\)/.exec(version);
    if (
      !match ||
      match[1] !== "2" ||
      Number(match[2]) < 1 ||
      (match[2] === "1" && Number(match[3]) < 285)
    )
      throw new Error(unavailable);
    // Check for a second owner of the UUID even if its cwd differs.
    const rows = JSON.parse(await run(cwd, ["agents", "--json", "--all"]));
    if (!Array.isArray(rows)) throw new Error(unavailable);
    return rows;
  }
  async function list() {
    const all = await roster();
    const rows = all.filter((row) => row.cwd === cwd && uuid.test(row.sessionId));
    const modified = rows.length ? await times(cwd) : new Map();
    return [
      ...new Map(
        rows.map((row) => [
          row.sessionId,
          {
            id: row.sessionId,
            title: row.name?.trim().slice(0, 90) || "Untitled",
            activity: modified.get(row.sessionId) ?? row.startedAt ?? 0,
            approximate: !modified.has(row.sessionId),
            blocked: blocked(row, all),
          },
        ]),
      ).values(),
    ];
  }

  async function send({ threadId, text }) {
    if (!uuid.test(threadId)) return failed("Invalid Claude session.");
    // An exclusive lease also serializes separate local preview processes.
    const path = join(tmpdir(), "point-review-" + threadId + ".lock");
    const lock = await open(path, "wx", 0o600).catch(() => null);
    if (!lock) return failed("Claude session locked. Check for another review before retrying.");
    try {
      const all = await roster().catch(() => null);
      if (!all) return failed(unavailable);
      const row = all.find((item) => item.sessionId === threadId && item.cwd === cwd);
      if (!row) return failed("Claude session unavailable in this checkout.");
      const reason = blocked(row, all);
      if (reason) return failed(reason + ". Check Claude Code, then retry.");
      try {
        const stdout = await run(
          cwd,
          [
            "-p",
            "--resume",
            threadId,
            "--output-format",
            "json",
            "--tools",
            "",
            "--strict-mcp-config",
            "--disable-slash-commands",
          ],
          text,
        );
        const result = JSON.parse(stdout);
        if (
          result.type !== "result" ||
          result.subtype !== "success" ||
          result.is_error !== false ||
          result.session_id !== threadId
        )
          return unknown;
        return { state: "sent", message: "Sent to Claude Code" };
      } catch {
        // The prompt may have been written already. Never repeat an unconfirmed turn.
        return unknown;
      }
    } finally {
      await lock.close();
      await unlink(path);
    }
  }
  return { provider: "claude", host: "local-cli", list, send, unavailable };
}

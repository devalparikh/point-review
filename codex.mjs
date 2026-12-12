// Node only. Connect to one existing Codex app-server, never start or resume a thread.

const endpoint = "ws://127.0.0.1:4500";
const unavailable = "Codex offline. Start codex app-server --listen ws://127.0.0.1:4500";
const unsupported = "Unsupported Codex queue. Use a compatible app-server or Copy JSON.";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

async function connect(run) {
  const socket = new globalThis.WebSocket(endpoint);
  let next = 0;
  const pending = new Map();
  function disconnect() {
    for (const { reject } of pending.values()) reject(new Error(unavailable));
    pending.clear();
  }
  socket.onclose = socket.onerror = disconnect;
  socket.onmessage = ({ data }) => {
    let response;
    try {
      response = JSON.parse(data);
      if (!response || typeof response !== "object") throw new Error();
    } catch {
      disconnect();
      socket.close();
      return;
    }
    // Notifications and server requests (including approvals) are never answered.
    if (response.method || !pending.has(response.id)) return;
    const { resolve, reject } = pending.get(response.id);
    pending.delete(response.id);
    if (response.error)
      reject(
        new Error(response.error.code === -32601 ? unsupported : "Codex rejected the request."),
      );
    else resolve(response.result);
  };
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ method, params, id }));
    });
  const deadline = setTimeout(() => {
    disconnect();
    socket.close();
  }, 8000);
  try {
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => {
        disconnect();
        reject(new Error(unavailable));
      };
    });
    await rpc("initialize", {
      clientInfo: { name: "point_review", title: "Point Review", version: "0.2.0" },
      capabilities: { experimentalApi: true, requestAttestation: false },
    });
    socket.send(JSON.stringify({ method: "initialized" }));
    return await run(rpc);
  } finally {
    clearTimeout(deadline);
    socket.close();
  }
}

function eligible(thread, id, cwd) {
  return (
    thread?.id === id &&
    thread.cwd === cwd &&
    thread.parentThreadId === null &&
    thread.environments?.[0]?.environmentId === "local" &&
    thread.environments[0].cwd === cwd
  );
}

async function choices(rpc, cwd) {
  const threads = [];
  let cursor = null;
  do {
    const page = await rpc("thread/loaded/list", { cursor, limit: 50 });
    for (const id of page.data) {
      if (!uuid.test(id)) continue;
      const { thread } = await rpc("thread/read", { threadId: id, includeTurns: false });
      if (
        thread?.cwd === cwd &&
        (thread.environments === undefined || thread.canAcceptDirectInput === undefined)
      )
        throw new Error(unsupported);
      if (!eligible(thread, id, cwd)) continue;
      threads.push({
        id,
        title: thread.name?.trim().slice(0, 90) || "Untitled",
        activity: (thread.recencyAt ?? thread.updatedAt ?? thread.createdAt ?? 0) * 1000,
        blocked: blocked(thread),
      });
    }
    cursor = page.nextCursor;
  } while (cursor);
  return threads;
}

const failed = (message) => ({ state: "failed", message });
const uncertain = {
  state: "unknown",
  message: "Delivery uncertain. Check this thread before sending again.",
};

async function deliver(rpc, cwd, { threadId, requestId, text }) {
  const { thread } = await rpc("thread/read", { threadId, includeTurns: false });
  if (!eligible(thread, threadId, cwd))
    return failed("Thread unavailable in this project. Reopen it in Codex.");
  const reason = blocked(thread);
  if (reason) return failed(reason);
  // Probe the experimental queue before writing. Never substitute turn/start or turn/steer.
  const queue = await rpc("thread/queue/list", { threadId, limit: 1 });
  if (!Array.isArray(queue?.data)) return failed(unsupported);
  try {
    const { queuedSubmission: ack } = await rpc("thread/queue/add", {
      threadId,
      clientUserMessageId: requestId,
      input: [{ type: "text", text, text_elements: [] }],
    });
    if (!ack?.id || ack.clientUserMessageId !== requestId) return uncertain;
    const queued = { state: "queued", message: "Queued in Codex" };
    try {
      const remaining = await rpc("thread/queue/list", { threadId, limit: 50 });
      if (
        !Array.isArray(remaining?.data) ||
        remaining.nextCursor ||
        remaining.data.some((item) => item.id === ack.id)
      )
        return queued;
      return { state: "sent", message: "Sent to Codex" };
    } catch {
      // The enqueue acknowledgement is conclusive even if the status read fails.
      return queued;
    }
  } catch (error) {
    if (error.message === unsupported) return failed(unsupported);
    // A dropped response may follow a committed write. Never retry that write blindly.
    return uncertain;
  }
}

function blocked(thread) {
  const { type, activeFlags } = thread.status ?? {};
  if (type === "active" && activeFlags?.includes("waitingOnApproval"))
    return "Waiting for approval. Resolve it in Codex, then retry.";
  if (type === "active" && activeFlags?.includes("waitingOnUserInput"))
    return "Waiting for an answer. Reply in Codex, then retry.";
  if (
    thread.canAcceptDirectInput !== true ||
    !(
      (type === "idle" && activeFlags === undefined) ||
      (type === "active" && Array.isArray(activeFlags) && activeFlags.length === 0)
    )
  ) {
    return "Cannot verify this thread is ready. Check its status in Codex.";
  }
  return null;
}

export function codexProvider(cwd, withConnection = connect) {
  return {
    provider: "codex",
    host: endpoint,
    unavailable,
    list: () => withConnection((rpc) => choices(rpc, cwd)),
    async send(request) {
      try {
        return await withConnection((rpc) => deliver(rpc, cwd, request));
      } catch (error) {
        return failed(
          error.message === unsupported
            ? unsupported
            : error.message === "Codex rejected the request."
              ? "Codex could not read this thread. Check it is open, then retry."
              : unavailable,
        );
      }
    },
  };
}

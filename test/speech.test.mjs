import { test } from "node:test";
import assert from "node:assert/strict";
import { segment } from "../src/local-mic.ts";
import { reviewHandler } from "../bridge.mjs";

test("a pause finalizes only targeted speech, preserving the target at onset", () => {
  let target = null;
  const saved = [];
  let selected;
  const process = segment(
    {
      begin: () => !!(selected = target),
      reset: () => {
        selected = null;
      },
      end: () => {
        const label = selected;
        return (text) => saved.push({ label, text });
      },
    },
    (pcm, finish) => {
      assert.ok(pcm instanceof Int16Array);
      assert.ok(pcm.length < 30 * 16000);
      finish("A note");
    },
  );
  function frames(n, power) {
    for (let i = 0; i < n; i++) process(new Float32Array(512).fill(power));
  }
  frames(10, 0.2);
  target = "Buy";
  frames(26, 0);
  frames(1, 0.15);
  frames(24, 0);
  assert.deepEqual(saved, []);
  frames(9, 0.1);
  target = "Other";
  frames(15, 0);
  frames(10, 0.05);
  assert.deepEqual(saved, []);
  frames(23, 0);
  assert.deepEqual(saved, [{ label: "Buy", text: "A note" }]);
  frames(14, 0.05);
  frames(23, 0);
  assert.equal(saved[1].label, "Other");
});

test("the bridge refuses raw audio by default, before listing or with an invalid session", async () => {
  for (const options of [{}, { t3Speech: true, providers: [] }]) {
    const handler = reviewHandler(3010, "/workspace/example", options);
    const headers = {
      host: "localhost:3010",
      origin: "http://localhost:3010",
      "sec-fetch-site": "same-origin",
      "content-type": "audio/pcm",
      "x-point-review": "1",
      "x-point-review-instance": "stale",
    };
    const request = async (headers, data) => {
      let status = 200;
      await handler(
        {
          headers,
          method: "POST",
          socket: { remoteAddress: "127.0.0.1" },
          async *[Symbol.asyncIterator]() {
            yield Buffer.from(data);
          },
        },
        {
          setHeader() {},
          writeHead(code) {
            status = code;
            return this;
          },
          end() {},
        },
      );
      return status;
    };
    assert.equal(await request(headers, ""), 403);
    if (options.t3Speech) {
      assert.equal(
        await request(
          { ...headers, "content-type": "application/json" },
          JSON.stringify({ action: "list" }),
        ),
        200,
      );
      assert.equal(await request(headers, ""), 403);
    }
  }
});

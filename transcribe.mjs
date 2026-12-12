// Executed by the local T3 runtime. Only signed 16-bit mono PCM arrives on stdin.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const bundle = dirname(dirname(process.execPath));
const speech = require(
  join(bundle, "Resources", "app.asar", "node_modules", "transcribe-cpp", "dist", "index.js"),
);
const input = readFileSync(0);
const samples = Float32Array.from(
  new Int16Array(input.buffer, input.byteOffset, input.length / 2),
  (sample) => sample / 32768,
);
const model = await speech.TranscribeModel.load(process.argv[2], { backend: "cpu" });
try {
  const result = await model.transcribe(samples, {});
  process.stdout.write(result.text);
} finally {
  model.dispose();
}

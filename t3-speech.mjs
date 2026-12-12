import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Optional local adapter for T3 Code on Apple silicon. No download, login or T3 server access.
const filename = "parakeet-unified-en-0.6b-Q8_0.gguf";
const digest = "4b50b6dd862bf6e346929aaf4f5eaacec003bfa3f56462d6c874b41ef2f38795";

async function verify(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (hash.digest("hex") !== digest) throw new Error("Unrecognized speech model");
}

export function t3Speech() {
  if (process.platform !== "darwin" || process.arch !== "arm64") return;
  const model = join(homedir(), ".t3", "userdata", "speech", "models", filename);
  if (!existsSync(model)) return;
  const worker = fileURLToPath(new URL("./transcribe.mjs", import.meta.url));
  for (const name of ["T3 Code", "T3 Code (Beta)", "T3 Code (Nightly)"]) {
    const bundle = join("/Applications", name + ".app", "Contents");
    const executable = join(bundle, "MacOS", name);
    const library = join(
      bundle,
      "Resources",
      "app.asar.unpacked",
      "node_modules",
      "@transcribe-cpp",
      "darwin-arm64-metal",
      "libtranscribe.dylib",
    );
    if (!existsSync(executable) || !existsSync(library)) continue;
    let verified, identity;
    return async (pcm) => {
      const { ino, size, mtimeMs } = statSync(model);
      const current = [ino, size, mtimeMs].join("-");
      if (!verified || current !== identity) {
        identity = current;
        verified = verify(model);
      }
      await verified;
      // Load the installed bindings in a short-lived process with no inherited app credentials.
      return new Promise((resolve, reject) => {
        const child = execFile(
          executable,
          [worker, model],
          {
            env: { ELECTRON_RUN_AS_NODE: "1", TRANSCRIBE_LIBRARY: library },
            timeout: 12000,
            maxBuffer: 65536,
          },
          (error, stdout) => {
            if (error) reject(new Error("Local dictation unavailable"));
            else resolve(stdout.trim());
          },
        );
        child.stdin.on("error", reject);
        child.stdin.end(pcm);
      });
    };
  }
}

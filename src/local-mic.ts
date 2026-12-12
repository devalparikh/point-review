// Browser audio is kept in memory. A local bridge only receives completed, targeted utterances.
export type Capture = {
  begin: () => boolean;
  shouldTranscribe?: () => boolean;
  end: () => (text: string) => void;
  reset: () => void;
  failed: (reason?: string) => void;
  ready: () => void;
  level?: (value: number) => void;
};

// A host can offer a separate consent-gated input when its embedded browser has no hardware.
export type MacInput = (capture: Capture) => () => void;

const sampleRate = 16000;
const worklet = `
class ReviewInput extends AudioWorkletProcessor {
  constructor(){
    super();
    this.block=new Float32Array(512);
    this.cursor=0;
    this.generation=0;
    this.port.onmessage=({data})=>{
      this.generation=data;
      this.cursor=0;
    };
  }
  process(inputs){
    if(this.generation===null)return true;
    const samples=inputs[0]?.[0];
    if(samples) for(const sample of samples){
      this.block[this.cursor++]=sample;
      if(this.cursor===this.block.length){
        this.port.postMessage({generation:this.generation,block:this.block});
        this.cursor=0;
      }
    }
    return true;
  }
}
registerProcessor("point-review-input", ReviewInput);
`;

// At 16 kHz a frame is 32 ms. Freeze the element at onset, before waiting for the pause.
export function segment(
  callbacks: Capture,
  submit: (pcm: Int16Array, done: (text: string) => void) => void,
) {
  let history: Float32Array[] = [];
  let blocks: Float32Array[] = [];
  let talking = false,
    targeted = false,
    voiced = 0,
    silence = 0,
    floor = 0.002;
  return (frame: Float32Array) => {
    const power = Math.sqrt(frame.reduce((sum, n) => sum + n * n, 0) / frame.length);
    callbacks.level?.(Math.min(1, power * 18));
    const loud = power > Math.max(0.004, floor * 2.6);
    if (!talking) {
      history.push(frame);
      if (history.length > 8) history.shift();
      if (!loud) {
        floor = 0.95 * floor + 0.05 * power;
        return;
      }
      talking = true;
      targeted = callbacks.begin();
      if (targeted) blocks = history;
      history = [];
    } else if (targeted) blocks.push(frame);
    if (loud) voiced++;
    silence = loud ? 0 : silence + 1;
    if (silence < 22 && voiced + silence < 900 && blocks.length < 920) return;
    if (targeted && voiced >= 5 && callbacks.shouldTranscribe?.() !== false) {
      const pcm = new Int16Array(blocks.length * 512);
      let pos = 0;
      for (const block of blocks)
        for (const value of block) pcm[pos++] = Math.max(-1, Math.min(1, value)) * 32767;
      submit(pcm, callbacks.end());
    } else callbacks.reset();
    talking = false;
    voiced = silence = 0;
    blocks = [];
  };
}

export function localMic(instance: string, callbacks: Capture, deviceId?: string) {
  let stopped = false;
  let generation = 0;
  let capture = new AbortController();
  let process = segment(callbacks, submit);
  let watchdog: number | undefined;
  let context: AudioContext | undefined,
    stream: MediaStream | undefined,
    node: AudioWorkletNode | undefined;
  const valid = () => !stopped && !document.hidden;
  function stop() {
    stopped = true;
    capture.abort();
    window.clearTimeout(watchdog);
    stream?.getTracks().forEach((t) => t.stop());
    if (node) {
      node.port.onmessage = null;
      node.disconnect();
    }
    void context?.close().catch(() => {});
    context = undefined;
  }
  function fail(error: unknown) {
    if (!valid()) return;
    stop();
    callbacks.failed(
      error instanceof DOMException && error.name === "NotAllowedError"
        ? "not-allowed"
        : error instanceof DOMException &&
            ["NotReadableError", "NotFoundError"].includes(error.name)
          ? "no-input"
          : "capture",
    );
  }
  let queue = Promise.resolve(),
    pending = 0;
  function submit(pcm: Int16Array, done: (text: string) => void) {
    const { signal } = capture;
    if (++pending > 3) return fail(new Error("Dictation busy"));
    queue = queue
      .then(async () => {
        if (!valid() || signal.aborted) return;
        const response = await fetch("/__point-review", {
          method: "POST",
          mode: "same-origin",
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "origin",
          headers: {
            "content-type": "audio/pcm",
            "x-point-review": "1",
            "x-point-review-instance": instance,
          },
          body: pcm.buffer as ArrayBuffer,
          signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
        });
        if (!response.ok) throw new Error("Transcription unavailable");
        const { text } = await response.json();
        if (typeof text !== "string") throw new Error("No transcript");
        if (!valid() || signal.aborted) return;
        pending--;
        done(text.trim());
      })
      .catch((error) => {
        if (!signal.aborted) fail(error);
      });
  }
  function watch() {
    window.clearTimeout(watchdog);
    watchdog = window.setTimeout(
      () => fail(new DOMException("No audio input", "NotReadableError")),
      5000,
    );
  }
  // Keep the device and audio graph ready. Invalidate both buffered frames and outstanding
  // recognition results so even a rapid pause/resume cannot join two separate utterances.
  function pause() {
    if (!stream || !node || stopped) return;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = false;
    });
    generation++;
    node.port.postMessage(null);
    window.clearTimeout(watchdog);
    capture.abort();
    process = segment(callbacks, submit);
    queue = Promise.resolve();
    pending = 0;
  }
  function resume() {
    if (!valid() || !stream || !node) return;
    capture = new AbortController();
    node.port.postMessage(generation);
    stream.getAudioTracks().forEach((track) => {
      track.enabled = true;
    });
    watch();
  }
  async function start() {
    watchdog = window.setTimeout(
      () => fail(new DOMException("Mic permission timed out", "NotAllowedError")),
      20000,
    );
    stream = await window.navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        noiseSuppression: true,
        echoCancellation: true,
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      },
    });
    if (!valid()) return stop();
    const audio = new AudioContext({ sampleRate });
    context = audio;
    const url = URL.createObjectURL(new Blob([worklet], { type: "text/javascript" }));
    try {
      await Promise.all([audio.resume(), audio.audioWorklet.addModule(url)]);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (!valid()) return;
    const source = audio.createMediaStreamSource(stream);
    node = new AudioWorkletNode(audio, "point-review-input");
    let ready = false;
    watch();
    node.port.onmessage = ({ data }) => {
      if (!valid() || capture.signal.aborted || data.generation !== generation) return;
      if (!ready) {
        ready = true;
        callbacks.ready();
      }
      watch();
      process(data.block);
    };
    node.onprocessorerror = fail;
    stream.getAudioTracks()[0].onended = fail;
    // The processor writes no output. Connecting it keeps the graph running without mic playback.
    source.connect(node).connect(audio.destination);
  }
  void start().catch(fail);
  return { stop, pause, resume };
}

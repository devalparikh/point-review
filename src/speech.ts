// Ordinary Web Speech can upload audio. Never start a recognizer without local mode.
interface Recognition {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  abort(): void;
  onspeechstart: () => void;
  onspeechend: () => void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  onresult: (event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
}

type Constructor = {
  new (): Recognition;
  available?(options: { langs: string[]; processLocally: true }): Promise<string>;
  install?(options: { langs: string[]; processLocally: true }): Promise<boolean>;
};
export type Listener = {
  begin: () => void;
  end: () => void;
  interim: (text: string) => void;
  final: (text: string) => void;
  reset: () => void;
  unavailable: (reason?: string) => void;
};

export function recognizer() {
  const browser = window as Window & {
    SpeechRecognition?: Constructor;
    webkitSpeechRecognition?: Constructor;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}
export const localEnglish = { langs: ["en-US"], processLocally: true as const };

export function listen(listener: Listener) {
  const Local = recognizer();
  let active = true;
  let current: Recognition | undefined;
  let timer: number | undefined;
  let shortRuns = 0;

  function cancel() {
    active = false;
    window.clearTimeout(timer);
    current?.abort();
    current = undefined;
  }
  function failed(reason?: string) {
    cancel();
    listener.unavailable(reason);
  }
  function start() {
    if (!active) return;
    if (!Local || document.hidden) return failed();
    try {
      const mic = new Local();
      if (!("processLocally" in mic)) return failed();
      mic.processLocally = true;
      if (mic.processLocally !== true) return failed();
      mic.lang = "en-US";
      mic.continuous = true;
      mic.interimResults = true;
      current = mic;
      const valid = () => active && current === mic && !document.hidden;
      let firstPending = 0;
      const started = performance.now();
      mic.onspeechstart = () => {
        if (valid()) listener.begin();
      };
      mic.onspeechend = () => {
        if (valid()) listener.end();
      };
      mic.onresult = ({ results, resultIndex }) => {
        if (!valid()) return;
        let partial = "";
        for (let i = Math.max(firstPending, resultIndex ?? 0); i < results.length; i++) {
          const item = results[i];
          const text = item[0].transcript.trim();
          if (item.isFinal) {
            firstPending = i + 1;
            shortRuns = 0;
            listener.final(text);
          } else if (text) partial += " " + text;
        }
        if (partial) listener.interim(partial.trim());
      };
      function rearm() {
        if (!valid()) return;
        current = undefined;
        listener.reset();
        // Some engines end a continuous session after silence. Avoid a hot loop on failure.
        shortRuns = performance.now() - started < 500 ? shortRuns + 1 : 0;
        if (shortRuns >= 3) return failed();
        timer = window.setTimeout(start, 180);
      }
      mic.onend = rearm;
      mic.onerror = ({ error }) => {
        if (!valid()) return;
        if (error === "no-speech") rearm();
        else failed(error);
      };
      mic.start();
    } catch {
      failed();
    }
  }
  start();
  return cancel;
}

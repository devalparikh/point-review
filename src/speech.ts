// Web Speech is experimental. The ordinary API may send audio off-device.
interface LocalRecognition {
  processLocally: boolean;
  lang: string;
  start(): void;
  abort(): void;
  onaudioend: () => void;
  onend: () => void;
  onerror: () => void;
  onresult: (event: { results: { isFinal: boolean; 0: { transcript: string } }[] }) => void;
}

type Constructor = new () => LocalRecognition;

export function listen(audioEnded: () => void, finish: (text?: string) => void) {
  const browser = window as Window & {
    SpeechRecognition?: Constructor;
    webkitSpeechRecognition?: Constructor;
  };
  const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  if (!Recognition || document.hidden) return null;
  const recognition = new Recognition();
  if (!("processLocally" in recognition)) return null;
  recognition.processLocally = true;
  if (recognition.processLocally !== true) return null;
  recognition.lang = "en-US";

  let active = true;
  function close(text?: string) {
    if (!active) return;
    active = false;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", checkVisibility);
    window.removeEventListener("pagehide", cancel);
    recognition.abort();
    finish(text);
  }
  function cancel() {
    close();
  }
  function checkVisibility() {
    if (document.hidden) cancel();
  }
  recognition.onaudioend = () => {
    if (active) audioEnded();
  };
  recognition.onend = recognition.onerror = cancel;
  recognition.onresult = ({ results }) => {
    if (results[0]?.isFinal) close(results[0][0].transcript.trim());
  };
  const timer = window.setTimeout(cancel, 20000);
  document.addEventListener("visibilitychange", checkVisibility);
  window.addEventListener("pagehide", cancel);
  try {
    recognition.start();
  } catch {
    cancel();
  }
  return cancel;
}

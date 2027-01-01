// Pure logic for Speech Assist. No DOM and no chrome.* calls, so it can be tested in Node.

export const LIMITS = Object.freeze({
  rate: { min: 0.5, max: 3, step: 0.1, default: 1 },
  pitch: { min: 0, max: 2, step: 0.1, default: 1 },
  volume: { min: 0, max: 1, step: 0.1, default: 1 },
  maxChars: 50000,
  chunkChars: 200,
});

export function clamp(value, { min, max, default: fallback }) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

// Split text into chunks of at most `max` characters, preferring sentence ends,
// then whitespace. Long text is never sent to the browser as one utterance.
export function splitIntoChunks(text, max = LIMITS.chunkChars) {
  const clean = String(text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…。！？\n]+[.!?…。！？]*[\s]*|\n+/g) ?? [clean];
  const chunks = [];
  let current = "";
  const flush = () => {
    const t = current.trim();
    if (t) chunks.push(t);
    current = "";
  };
  for (const sentence of sentences) {
    if (sentence.length > max) {
      flush();
      for (const piece of hardSplit(sentence, max)) chunks.push(piece);
      continue;
    }
    if ((current + sentence).length > max) flush();
    current += sentence;
  }
  flush();
  return chunks;
}

function hardSplit(sentence, max) {
  const pieces = [];
  let rest = sentence.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < max / 2) cut = max;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

// Only voices the browser reports as local are offered. There is no remote fallback.
export function localVoices(voices) {
  return (voices ?? []).filter((v) => v && v.localService === true);
}

export function pickVoice(voices, savedURI, browserLang = "en") {
  if (!voices.length) return null;
  const saved = voices.find((v) => v.voiceURI === savedURI);
  if (saved) return saved;
  const lang = String(browserLang).toLowerCase();
  const base = lang.split("-")[0];
  return (
    voices.find((v) => v.lang && v.lang.toLowerCase() === lang) ||
    voices.find((v) => v.lang && v.lang.toLowerCase().split(/[-_]/)[0] === base) ||
    voices[0]
  );
}

export function voiceLabel(voice) {
  return `${voice.name} (${voice.lang || "language unknown"}) - Local`;
}

const IGNORED_ERRORS = new Set(["interrupted", "canceled"]);

// Plays chunks one at a time. `synth` is window.speechSynthesis (or a fake in tests).
// onChange receives { status, index, total, message } with status one of:
// idle | speaking | paused | finished | error
export function createPlayer({ synth, Utterance, onChange }) {
  let generation = 0;
  let chunks = [];
  let index = 0;
  let settings = null;
  let status = "idle";

  const emit = (extra = {}) =>
    onChange({ status, index, total: chunks.length, message: "", ...extra });

  function playCurrent() {
    const gen = generation;
    const utterance = new Utterance(chunks[index]);
    utterance.voice = settings.voice;
    if (settings.voice?.lang) utterance.lang = settings.voice.lang;
    utterance.rate = settings.rate;
    utterance.pitch = settings.pitch;
    utterance.volume = settings.volume;
    utterance.onend = () => {
      if (gen !== generation) return;
      index += 1;
      if (index >= chunks.length) {
        status = "finished";
        emit();
      } else {
        playCurrent();
      }
    };
    utterance.onerror = (event) => {
      if (gen !== generation) return;
      if (IGNORED_ERRORS.has(event?.error)) return;
      generation += 1;
      synth.cancel();
      status = "error";
      emit({ message: `This voice stopped (${event?.error || "unknown error"}). Try another voice.` });
    };
    synth.speak(utterance);
  }

  return {
    get status() {
      return status;
    },
    speak(text, options) {
      const parts = splitIntoChunks(text);
      if (!parts.length) {
        status = "error";
        chunks = [];
        emit({ message: "Enter some text first." });
        return false;
      }
      if (!options?.voice) {
        status = "error";
        chunks = [];
        emit({ message: "No local voice is available." });
        return false;
      }
      generation += 1;
      synth.cancel();
      chunks = parts;
      index = 0;
      settings = options;
      status = "speaking";
      emit();
      playCurrent();
      return true;
    },
    pause() {
      if (status !== "speaking") return;
      synth.pause();
      status = "paused";
      emit();
    },
    resume() {
      if (status !== "paused") return;
      synth.resume();
      status = "speaking";
      emit();
    },
    stop() {
      generation += 1;
      synth.cancel();
      const was = status;
      status = "idle";
      chunks = [];
      index = 0;
      if (was !== "idle") emit();
    },
  };
}

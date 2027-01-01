import { LIMITS, clamp, createPlayer, localVoices, pickVoice, voiceLabel } from "./core.js";

const $ = (id) => document.getElementById(id);
const els = {
  text: $("text"), count: $("count"), clear: $("clear"), voice: $("voice"),
  problem: $("voice-problem"), problemText: $("voice-problem-text"), retry: $("retry"),
  rate: $("rate"), pitch: $("pitch"), volume: $("volume"),
  rateOut: $("rate-out"), pitchOut: $("pitch-out"), volumeOut: $("volume-out"),
  speak: $("speak"), stop: $("stop"), status: $("status"),
};
const PREFS_KEY = "speech-assist-prefs";
const synth = window.speechSynthesis;
let voices = [];

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; }
}
function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      voiceURI: els.voice.value, rate: els.rate.value, pitch: els.pitch.value, volume: els.volume.value,
    }));
  } catch { /* storage unavailable: settings just are not remembered */ }
}

function showOutputs() {
  els.rateOut.textContent = `${Number(els.rate.value).toFixed(1)}x`;
  els.pitchOut.textContent = Number(els.pitch.value).toFixed(1);
  els.volumeOut.textContent = Number(els.volume.value).toFixed(1);
}

function setStatus(text) { els.status.textContent = text; }

function refreshVoices() {
  const prefs = loadPrefs();
  voices = localVoices(synth.getVoices());
  els.voice.replaceChildren(...voices.map((v) => {
    const option = document.createElement("option");
    option.value = v.voiceURI;
    option.textContent = voiceLabel(v);
    return option;
  }));
  const chosen = pickVoice(voices, prefs.voiceURI, navigator.language);
  if (chosen) els.voice.value = chosen.voiceURI;
  const none = voices.length === 0;
  els.voice.disabled = none;
  els.problem.hidden = !none;
  if (none) {
    els.problemText.textContent = "No local voices found on this device yet. Remote voices are not used.";
    setStatus("No local voices available");
  } else if (player.status === "idle") {
    setStatus("Ready");
  }
  updateButtons();
}

const player = createPlayer({
  synth,
  Utterance: window.SpeechSynthesisUtterance,
  onChange({ status, index, total, message }) {
    if (status === "speaking") setStatus(`Speaking part ${index + 1} of ${total}`);
    else if (status === "paused") setStatus(`Paused at part ${index + 1} of ${total}`);
    else if (status === "finished") setStatus("Finished");
    else if (status === "error") setStatus(message);
    else setStatus(voices.length ? "Ready" : "No local voices available");
    updateButtons();
  },
});

function updateButtons() {
  const s = player.status;
  els.speak.textContent = s === "speaking" ? "Pause" : s === "paused" ? "Resume" : "Speak";
  els.speak.disabled = voices.length === 0;
  els.stop.disabled = s !== "speaking" && s !== "paused";
}

function currentOptions() {
  return {
    voice: voices.find((v) => v.voiceURI === els.voice.value) || null,
    rate: clamp(els.rate.value, LIMITS.rate),
    pitch: clamp(els.pitch.value, LIMITS.pitch),
    volume: clamp(els.volume.value, LIMITS.volume),
  };
}

function onSpeakOrPause() {
  if (player.status === "speaking") player.pause();
  else if (player.status === "paused") player.resume();
  else player.speak(els.text.value, currentOptions());
}

els.speak.addEventListener("click", onSpeakOrPause);
els.stop.addEventListener("click", () => player.stop());
els.clear.addEventListener("click", () => { els.text.value = ""; updateCount(); els.text.focus(); });
els.retry.addEventListener("click", refreshVoices);
els.text.addEventListener("input", updateCount);
for (const el of [els.voice, els.rate, els.pitch, els.volume]) {
  el.addEventListener("input", () => { showOutputs(); savePrefs(); });
}

function updateCount() {
  els.count.textContent = `${els.text.value.length.toLocaleString("en-US")} / ${LIMITS.maxChars.toLocaleString("en-US")} characters`;
}

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    if (!els.speak.disabled) onSpeakOrPause();
  } else if (event.key === "Escape" && event.target !== els.text && !els.stop.disabled) {
    event.preventDefault();
    player.stop();
  }
});

window.addEventListener("pagehide", () => synth.cancel());

if (!synth || !window.SpeechSynthesisUtterance) {
  els.speak.disabled = true;
  els.voice.disabled = true;
  setStatus("Speech synthesis is not supported in this browser.");
} else {
  const prefs = loadPrefs();
  if (prefs.rate != null) els.rate.value = clamp(prefs.rate, LIMITS.rate);
  if (prefs.pitch != null) els.pitch.value = clamp(prefs.pitch, LIMITS.pitch);
  if (prefs.volume != null) els.volume.value = clamp(prefs.volume, LIMITS.volume);
  showOutputs();
  updateCount();
  synth.addEventListener("voiceschanged", refreshVoices);
  refreshVoices();
}

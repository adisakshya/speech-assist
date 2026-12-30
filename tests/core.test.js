import test from "node:test";
import assert from "node:assert/strict";
import { LIMITS, clamp, splitIntoChunks, localVoices, pickVoice, createPlayer } from "../core.js";

const voice = (name, lang, local = true) => ({ name, lang, localService: local, voiceURI: name });

test("splitIntoChunks: empty and whitespace give no chunks", () => {
  assert.deepEqual(splitIntoChunks(""), []);
  assert.deepEqual(splitIntoChunks("  \n "), []);
  assert.deepEqual(splitIntoChunks(undefined), []);
});

test("splitIntoChunks: respects max, loses no words, handles 20,000+ chars", () => {
  const text = Array.from({ length: 800 }, (_, i) => `Sentence number ${i} is short.`).join(" ");
  assert.ok(text.length > 20000);
  const chunks = splitIntoChunks(text);
  assert.ok(chunks.every((c) => c.length <= LIMITS.chunkChars));
  assert.equal(chunks.join(" ").replace(/\s+/g, " "), text.replace(/\s+/g, " "));
});

test("splitIntoChunks: one very long sentence is hard split", () => {
  const text = "word ".repeat(300).trim();
  const chunks = splitIntoChunks(text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= LIMITS.chunkChars));
  const noSpaces = "x".repeat(500);
  assert.deepEqual(splitIntoChunks(noSpaces).map((c) => c.length), [200, 200, 100]);
});

test("clamp: pitch accepts intermediate steps, clamps and falls back", () => {
  assert.equal(clamp("1.1", LIMITS.pitch), 1.1);
  assert.equal(clamp(5, LIMITS.pitch), 2);
  assert.equal(clamp(-1, LIMITS.pitch), 0);
  assert.equal(clamp("abc", LIMITS.rate), 1);
});

test("localVoices: remote voices are never offered", () => {
  const list = [voice("a", "en-US"), voice("b", "en-US", false), { name: "c", lang: "en" }];
  assert.deepEqual(localVoices(list).map((v) => v.name), ["a"]);
  assert.deepEqual(localVoices([voice("r", "en", false)]), []);
  assert.deepEqual(localVoices(undefined), []);
});

test("pickVoice: saved, then language match, then first, then null", () => {
  const list = [voice("fr", "fr-FR"), voice("uk", "en-GB"), voice("us", "en-US")];
  assert.equal(pickVoice(list, "uk", "en-US").name, "uk");
  assert.equal(pickVoice(list, "gone", "en-US").name, "us");
  assert.equal(pickVoice(list, undefined, "en-AU").name, "uk");
  assert.equal(pickVoice(list, undefined, "de").name, "fr");
  assert.equal(pickVoice([], "x", "en"), null);
});

function fakeSynth() {
  const synth = {
    spoken: [], calls: [],
    speak(u) { this.spoken.push(u); this.calls.push("speak"); },
    cancel() { this.calls.push("cancel"); },
    pause() { this.calls.push("pause"); },
    resume() { this.calls.push("resume"); },
  };
  return synth;
}
class FakeUtterance { constructor(text) { this.text = text; } }
const opts = (extra = {}) => ({ voice: voice("a", "en-US"), rate: 1, pitch: 1.1, volume: 0.5, ...extra });

function setup() {
  const synth = fakeSynth();
  const events = [];
  const player = createPlayer({ synth, Utterance: FakeUtterance, onChange: (e) => events.push(e) });
  return { synth, events, player };
}

test("player: plays chunks in order, applies settings, finishes", () => {
  const { synth, events, player } = setup();
  const text = "A".repeat(150) + ". " + "B".repeat(150) + ".";
  assert.equal(player.speak(text, opts()), true);
  assert.equal(synth.spoken.length, 1);
  const first = synth.spoken[0];
  assert.equal(first.pitch, 1.1);
  assert.equal(first.volume, 0.5);
  assert.equal(first.lang, "en-US");
  first.onend();
  assert.equal(synth.spoken.length, 2);
  synth.spoken[1].onend();
  assert.equal(player.status, "finished");
  assert.equal(events.at(-1).status, "finished");
});

test("player: pause, resume, stop", () => {
  const { synth, player } = setup();
  player.speak("Hello there.", opts());
  player.pause();
  assert.equal(player.status, "paused");
  player.resume();
  assert.equal(player.status, "speaking");
  player.stop();
  assert.equal(player.status, "idle");
  assert.ok(synth.calls.includes("pause") && synth.calls.includes("resume"));
  assert.equal(synth.calls.at(-1), "cancel");
});

test("player: events from a stopped utterance are ignored", () => {
  const { synth, events, player } = setup();
  player.speak("One. " + "x".repeat(250), opts());
  const stale = synth.spoken[0];
  player.stop();
  const before = synth.spoken.length;
  stale.onend();
  assert.equal(synth.spoken.length, before);
  assert.equal(player.status, "idle");
  assert.equal(events.some((e) => e.status === "error"), false);
});

test("player: empty text and no voice show clear errors and speak nothing", () => {
  const { synth, events, player } = setup();
  assert.equal(player.speak("   ", opts()), false);
  assert.equal(events.at(-1).message, "Enter some text first.");
  assert.equal(player.speak("Hi", opts({ voice: null })), false);
  assert.equal(events.at(-1).message, "No local voice is available.");
  assert.equal(synth.spoken.length, 0);
});

test("player: a real voice error shows a message; interrupted/canceled are ignored", () => {
  const { synth, events, player } = setup();
  player.speak("Hello there.", opts());
  synth.spoken[0].onerror({ error: "interrupted" });
  assert.equal(player.status, "speaking");
  synth.spoken[0].onerror({ error: "synthesis-failed" });
  assert.equal(player.status, "error");
  assert.match(events.at(-1).message, /synthesis-failed.*Try another voice/);
});

test("player: pause and resume do nothing in the wrong state", () => {
  const { synth, player } = setup();
  player.pause();
  player.resume();
  assert.deepEqual(synth.calls, []);
});

// Optional real-Chromium check (not part of `npm test`). Needs Playwright with Chromium installed.
// Serves the side panel page from a local HTTP server (chrome.* APIs are NOT available there), and
// drives it with a fake speechSynthesis. It does NOT load the extension: unpacked load, toolbar click,
// the service worker and the real side panel must be checked by hand in Chrome.
const { chromium } = require("playwright");
const path = require("path");
const os = require("os");
const fs = require("fs");
const http = require("http");

const ext = path.resolve(__dirname, "..", "..");
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`); };

(async () => {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json" };
  const server = http.createServer((req, res) => {
    const file = path.join(ext, decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "sidepanel.html");
    if (!file.startsWith(ext) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "content-security-policy": "default-src 'self'; script-src 'self'; object-src 'self'" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  console.log("Chromium", browser.version());
  const ctx = await browser.newContext();
  const id = null;

  // Page 1: real browser voices (likely none in this container).
  const errors = [];
  const real = await ctx.newPage();
  real.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  real.on("pageerror", (e) => errors.push(String(e)));
  await real.goto(`${base}/sidepanel.html`);
  await real.waitForTimeout(1000);
  const realVoices = await real.evaluate(() => speechSynthesis.getVoices().map((v) => [v.name, v.localService]));
  console.log("real voices:", JSON.stringify(realVoices));
  const status = await real.textContent("#status");
  if (realVoices.filter((v) => v[1]).length === 0) {
    check("no local voices: clear unavailable state, Speak disabled", /No local voices/.test(status) && await real.isDisabled("#speak") && await real.isVisible("#retry"), status);
  } else {
    check("local voices listed", (await real.locator("#voice option").count()) > 0);
  }
  check("no console or page errors (real voices page)", errors.length === 0, errors.join(" | "));

  // Page 2: fake synth injected before the page script runs, to exercise UI wiring.
  const fake = await ctx.newPage();
  const errors2 = [];
  fake.on("console", (m) => { if (m.type() === "error") errors2.push(m.text()); });
  fake.on("pageerror", (e) => errors2.push(String(e)));
  await fake.addInitScript(() => {
    const voices = [
      { name: "Local A", lang: "en-US", localService: true, voiceURI: "local-a", default: true },
      { name: "Remote B", lang: "en-GB", localService: false, voiceURI: "remote-b" },
    ];
    const log = [];
    window.__log = log;
    const synth = new EventTarget();
    synth.getVoices = () => voices;
    synth.speak = (u) => { log.push(["speak", u.text, u.voice && u.voice.voiceURI, u.rate, u.pitch, u.volume]); window.__current = u; };
    synth.cancel = () => log.push(["cancel"]);
    synth.pause = () => log.push(["pause"]);
    synth.resume = () => log.push(["resume"]);
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  });
  await fake.goto(`${base}/sidepanel.html`);
  const options = await fake.locator("#voice option").allTextContents();
  check("remote voice not listed; local voice labelled in text", options.length === 1 && /Local A.*Local$/.test(options[0]), JSON.stringify(options));

  await fake.focus("#pitch");
  await fake.keyboard.press("ArrowRight");
  const pitch = await fake.inputValue("#pitch");
  check("pitch arrow key reaches intermediate value (#3)", pitch === "1.1", `pitch=${pitch}`);

  await fake.fill("#text", "Synthetic text for testing. Second sentence here.");
  await fake.click("#speak");
  let log = await fake.evaluate(() => window.__log);
  const spoke = log.find((e) => e[0] === "speak");
  check("Speak sends text with chosen voice and pitch", spoke && spoke[2] === "local-a" && spoke[4] === 1.1, JSON.stringify(spoke));
  check("status announces speaking; button becomes Pause", /Speaking part 1 of 1/.test(await fake.textContent("#status")) && (await fake.textContent("#speak")) === "Pause");
  await fake.click("#speak");
  check("Pause then label Resume", (await fake.textContent("#speak")) === "Resume" && /Paused/.test(await fake.textContent("#status")));
  await fake.keyboard.press("Control+Enter");
  check("Ctrl+Enter resumes", (await fake.textContent("#speak")) === "Pause");
  await fake.evaluate(() => window.__current.onend());
  check("end of speech shows Finished", /Finished/.test(await fake.textContent("#status")));
  await fake.click("#speak");
  await fake.click("#stop");
  log = await fake.evaluate(() => window.__log.map((e) => e[0]));
  check("Stop cancels speech", log.at(-1) === "cancel" && /Ready/.test(await fake.textContent("#status")));
  await fake.fill("#text", "");
  await fake.click("#speak");
  check("empty text shows message", /Enter some text/.test(await fake.textContent("#status")));
  await fake.fill("#text", "Error path test.");
  await fake.click("#speak");
  await fake.evaluate(() => window.__current.onerror({ error: "synthesis-failed" }));
  check("voice error shows message", /Try another voice/.test(await fake.textContent("#status")));
  check("no console or page errors (fake voices page)", errors2.length === 0, errors2.join(" | "));

  await browser.close();
  server.close();
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})().catch((e) => { console.error("HARNESS ERROR", e); process.exit(2); });

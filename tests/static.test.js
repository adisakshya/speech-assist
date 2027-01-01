import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const packaged = ["manifest.json", "background.js", "core.js", "sidepanel.html", "sidepanel.css", "sidepanel.js"];

test("#1 manifest is MV3 with action, side panel and service worker", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.action);
  assert.equal(manifest.browser_action, undefined);
  assert.equal(manifest.action.default_popup, undefined);
  assert.equal(manifest.side_panel.default_path, "sidepanel.html");
  assert.equal(manifest.background.service_worker, "background.js");
  for (const f of [manifest.side_panel.default_path, manifest.background.service_worker, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)]) {
    assert.ok(existsSync(join(root, f)), `${f} exists`);
  }
});

test("#4 permissions are exactly sidePanel; no host permissions, content scripts or activeTab", () => {
  assert.deepEqual(manifest.permissions, ["sidePanel"]);
  for (const key of ["host_permissions", "optional_host_permissions", "content_scripts", "content_security_policy", "options_page", "options_ui"]) {
    assert.equal(manifest[key], undefined, key);
  }
  assert.doesNotMatch(read("manifest.json"), /activeTab/);
});

test("#2 no http(s) URLs in any packaged file", () => {
  for (const f of packaged) assert.doesNotMatch(read(f), /https?:\/\//i, f);
  const html = read("sidepanel.html");
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/i, "no inline script");
  assert.doesNotMatch(html, /\son\w+\s*=/i, "no inline event handlers");
  assert.doesNotMatch(html, /<style/i, "no inline style element");
});

test("#2 removed v1 popup and vendor dependencies", () => {
  assert.equal(existsSync(join(root, "popup.html")), false);
  assert.equal(existsSync(join(root, "assets")), false);
});

test("#3 pitch and volume sliders use fine steps; rate 0.5-3", () => {
  const html = read("sidepanel.html");
  const input = (id) => html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))[0];
  assert.match(input("pitch"), /step="0\.1"/);
  assert.match(input("volume"), /step="0.1"/);
  assert.match(input("rate"), /min="0\.5"[^>]*max="3"[^>]*step="0\.1"/);
});

test("accessibility: every form control has a label, status is a polite live region", () => {
  const html = read("sidepanel.html");
  for (const id of ["text", "voice", "rate", "pitch", "volume"]) {
    assert.match(html, new RegExp(`<label for="${id}">`), `label for ${id}`);
  }
  assert.match(html, /id="status"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /Esc stops/);
});

test("#5 README describes the side panel and has no options-page or unsupported claims", () => {
  const readme = read("README.md");
  assert.match(readme, /side panel/i);
  assert.doesNotMatch(readme, /on the options page/i);
  assert.doesNotMatch(readme, /do not send the text/i);
  assert.doesNotMatch(readme, /works offline|fully offline/i);
  for (const word of ["Speed", "Pitch", "Volume", "Speak", "Pause", "Stop"]) assert.match(readme, new RegExp(word));
});

test("sidepanel.js never fetches or opens network connections", () => {
  assert.doesNotMatch(read("sidepanel.js") + read("core.js") + read("background.js"), /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|importScripts)\b/);
});

test("manifest version is a valid Chrome version string (P1 regression)", () => {
  // Chrome accepts 1 to 4 dot-separated integers, each 0-65535, no suffix; a label belongs in version_name.
  assert.match(manifest.version, /^\d+(\.\d+){0,3}$/);
  for (const part of manifest.version.split(".")) assert.ok(Number(part) <= 65535, `${part} in range`);
  assert.equal(manifest.version, "2.0.0");
  assert.equal(manifest.version_name, "2.0.0-prototype");
});

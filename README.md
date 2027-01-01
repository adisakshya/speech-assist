# Speech Assist

Speech Assist is a Chrome extension that reads text aloud using the text-to-speech voices already installed in your browser or operating system.

> **Status: v2 private prototype (Manifest V3).** Not published, not on the Chrome Web Store, and only tested as described under [Testing](#testing). Tracked in [#7](https://github.com/adisakshya/speech-assist/issues/7) (design: [#6](https://github.com/adisakshya/speech-assist/issues/6)). It replaces the old Manifest V2 popup, which no longer loads in current Chrome ([#1](https://github.com/adisakshya/speech-assist/issues/1)).

## What changed from v1

- The toolbar icon now opens a **side panel**, not a popup.
- No third-party libraries and nothing loaded from the network. All scripts and styles are in this repository ([#2](https://github.com/adisakshya/speech-assist/issues/2)).
- The only permission is `sidePanel`. The unused `activeTab` permission is gone ([#4](https://github.com/adisakshya/speech-assist/issues/4)).
- Pitch moves in steps of 0.1 ([#3](https://github.com/adisakshya/speech-assist/issues/3)).
- Pause, resume and stop were added.
- There is no options page. Every setting is in the side panel ([#5](https://github.com/adisakshya/speech-assist/issues/5)).

## How to use

1. Copy the text you want to hear.
2. Click the Speech Assist icon in the toolbar. The side panel opens.
3. Paste the text into **Text to read** (up to 50,000 characters).
4. Choose a **Voice**, then adjust **Speed** (0.5x to 3x), **Pitch** (0 to 2) and **Volume** (0 to 1).
5. Press **Speak**. The button becomes **Pause**, then **Resume**. **Stop** ends playback.

Keyboard: Ctrl+Enter (Cmd+Enter on Mac) speaks or pauses. Esc stops when the cursor is not in the text box.

Only pasted or typed text is read. The extension does not read web pages or selected text.

### Voices

- Only voices the browser reports as **local** are listed. Remote voices are never used, and there is no fallback to them.
- If the browser reports no local voice, the panel says so and offers **Retry**. Which voices exist depends on your browser and operating system.
- Speed, pitch and volume may not apply to every voice.
- Closing the side panel stops speech.
- The extension's own code makes no network request. This README does not claim anything about what your system's voices do with text, or about offline use, because neither has been tested.

## Install the prototype (unpacked)

1. Use Chrome 116 or newer.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder.
4. Pin the Speech Assist icon if you like, then click it.

## Testing

```
npm test
```

Runs Node's built-in test runner with no dependencies. It covers text chunking, local-voice filtering, playback, pause, resume, stop, empty-text and voice-error paths, and static checks of the manifest, the side panel markup, and this README. It does not run Chrome.

An optional browser check, `node tests/browser/run.cjs` (needs Playwright and Chromium), serves the side panel page locally and drives it with a fake speech engine. It does not load the extension itself, so unpacked loading, the toolbar click and the real side panel still need a manual check in Chrome. See the pull request for what was and was not checked.

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Manifest V3, side panel, `sidePanel` permission only |
| `background.js` | Opens the side panel when the toolbar icon is clicked |
| `sidepanel.html`, `sidepanel.css`, `sidepanel.js` | The interface |
| `core.js` | Text chunking, voice selection and playback logic (tested in Node) |
| `tests/` | Node tests |

## Personal use

FOR PERSONAL USE ONLY: The Speech Assist Chrome Application is for non-commercial use only. You may not attempt to download the resulting TTS audio or use the resulting TTS audio for any purpose including but not limited to: text to speech ivr prompts, text to speech course materials, text to speech distribution, text to speech presentations, text to speech audio books, text to speech podcasts, text to speech radio, text to speech tv, text to speech web cast or any other text to speech broadcast.

## Changelog

- 2.0.0-prototype: Manifest V3 side-panel rewrite (private, unpacked).
- 1.0.0: Initial release (Manifest V2 popup).

Adisakshya – [Website](https://adisakshya.github.io)

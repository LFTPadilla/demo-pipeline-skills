---
name: product-demo-video
description: Builds a narrated product demo of a web app. It writes a narration table, records the app with mocked API data, generates a voice, syncs captions and chapter chips, renders an MP4, and runs the checks. Use for a stakeholder demo, a release tour, or a narrated walkthrough of UI.
---

# Product demo video

One narration table drives the voice, the captions, and the chapter chips.
One cue is one sentence and one highlight.
The highlight ring is in the recording. The captions, the chapter chips, and the corner map are placed on the voice clock.

This skill includes the browser-recording flow (one clip per cue, a corner marker, a sync check) and the composition flow (chapter chips, captions, a corner map, a HyperFrames `index.html`).

## Needs

- Node 20 or newer, ffmpeg, ffprobe, and fontconfig (`fc-match`).
- Playwright. Install it in the demo project with `npm install playwright`, then `npx playwright install chromium`.
- A voice provider. See the table below. `silent` needs no key and writes placeholder audio.
- HyperFrames for the default render: `npx hyperframes skills update`. `render.mjs` runs `npx --yes hyperframes@0.8.143 render`. If that command fails, it renders with ffmpeg.

## Voice providers

Set `voice.provider` in `demo.config.json`, or set `VOICE_PROVIDER`.
Set `voice.id`, or set `VOICE_ID`. Keys come only from the environment. The scripts never print a key.

| Provider | Setting | Quality | Cost | Key |
|---|---|---|---|---|
| ElevenLabs `eleven_v4` | `elevenlabs` | Highest | About $0.08 per 1,000 characters (public list, 2026-10-20) | `ELEVENLABS_API_KEY` |
| Deepgram Aura-2 | `deepgram` | Medium | $0.030 per 1,000 characters, pay as you go (public list, 2026-10-20) | `DEEPGRAM_API_KEY` |
| voice-studio | `voice-studio` | Local voice profile | Free. Uses CPU or GPU and downloads a model | none |
| Silent placeholder | `silent` | No speech | Free | none |

Speech-to-text is off unless `demo.config.json` has `"stt": true`. It then calls Deepgram Nova-3 pre-recorded and needs `DEEPGRAM_API_KEY`. That check is $0.0043 per minute on the public pay-as-you-go list (2026-10-20). A missing key does not run the check.

A missing voice key stops the run. The error names the variable and the cheaper or free option.
Prices change. Read the vendor pricing page before a long run.

`voice.id` for Deepgram is an Aura-2 model name, for example `aura-2-thalia-en`.
`voice.id` for ElevenLabs is the voice id from your ElevenLabs account.
`voice.id` for voice-studio is a profile name from `vsay -L`, for example `narrator`.

## Project files

| File | Role |
|---|---|
| `narration.md` | The only spoken text. Columns: `id`, `start (s)`, `on screen`, `line`, and the optional `proof` and `audio` |
| `demo.config.json` | URL, port, size, colors, voice provider, voice id, and the optional `useMocks` |
| `scenario.mjs` | Groups, cues, and `mocks` for API responses |
| `index.html` | Written by `sync.mjs`. HyperFrames composition |
| `out/<name>.mp4` | The rendered video |
| `out/quiz.md` | Written by `quiz.mjs`. One question per chapter |

Cue ids look like `A.1`. The letter is the chapter. The number is the line.

Columns are read by name from the header row. A new column never moves the old
ones, and a table with no header keeps the first four positions.

## Commands

Run them from anywhere. Replace `PROJECT` with the demo folder.

```bash
node <skill>/scripts/build.mjs PROJECT
node <skill>/scripts/voice.mjs PROJECT
node <skill>/scripts/record.mjs PROJECT
node <skill>/scripts/sync.mjs PROJECT
node <skill>/scripts/render.mjs PROJECT
node <skill>/scripts/check.mjs PROJECT
node <skill>/scripts/quiz.mjs PROJECT
node <skill>/scripts/self-check.mjs
node <skill>/scripts/gates-check.mjs
```

`build.mjs` runs voice, record, sync, render, and check.
`render.mjs` tries HyperFrames 0.8.143 first. It uses ffmpeg only when that command fails.
`sync.mjs` writes `index.html` with the captions, the chips, and the corner map.
`quiz.mjs` reads `out/timing.json` and writes `out/quiz.md`. Run it after `sync.mjs`.

## The proof column

A spoken line is a claim. The `proof` column names what makes it true.

| Cell | What it means |
|---|---|
| `test:<path or node id>` | `check.mjs` runs `pytest` on it in the project and fails on a non-zero exit |
| `cmd:<shell command>` | `check.mjs` runs the command in the project and fails on a non-zero exit |
| `manual:<who> <YYYY-MM-DD>` | A person checked it. It fails when the date is older than 90 days |
| empty | No claim is checked. `check.mjs` reports the count and does not fail |

Set `PROOF_TEST` to change the test runner, for example `PROOF_TEST="uv run pytest"`.

## The audio column

An `audio` cell holds the owner's own recording of that line, as a path from the
project. It replaces the voice provider for that row, and it needs
`DEEPGRAM_API_KEY` to write the caption from the transcript.

    | A.3 |  | The retry |  |  | voice/a3-owner.m4a |

Leave `line` empty to take the words from the transcript. Fill both to keep your
own wording as the caption.

A chapter the owner cannot record is a chapter the owner cannot explain. That is
the point of the column, not a problem with it.

## The live pass

`useMocks` defaults to `true`. Set it to `false` for a second recording against
the real handlers.

    node <skill>/scripts/record.mjs PROJECT   # writes out/timeline.json

`record.mjs` then installs no mocks, and it fails with exit code 3 when a cue
finds no target or when the app answers a 4xx or 5xx. `check.mjs` reads the
`live` block of `out/timeline.json` and fails the build for the same reasons.

Run the live pass with the same `scenario.mjs`. The first pass makes the video.
The live pass proves the app answers.

## Corner map

`map` in `demo.config.json` is optional.

| Field | Meaning |
|---|---|
| `map.steps` | The list of steps. Each step has `id` and `label`. |
| `map.scenes` | One entry per cue id. |
| `scenes.<id>.step` | The step that is highlighted during that cue. |
| `scenes.<id>.dock` | `tr`, `br`, `tl`, or `bl`. |
| `scenes.<id>.hide` | `true` hides the map for that cue. |

The map is on screen only during that cue. A missing cue entry hides the map for that cue.

## Scenario

```js
export default {
  mocks: [{ url: '**/api/tasks', json: [{ id: '1', title: 'Ship the notes', priority: 'High' }] }],
  groups: [{
    id: 'A',
    title: 'Inbox',
    slide: { title: 'Inbox', text: 'See what needs a reply.' },
    setup: async (page, base) => { await page.goto(base + '/'); },
    cues: [
      { id: 'A.1', target: '#col-priority' },
      { id: 'A.2', target: '#open-1', action: 'click' },
    ],
  }],
};
```

`action` is `highlight` (default), `hover`, or `click`. A click runs at the end of the line.
`mocks` are installed before the first navigation. The app should call relative URLs.

## Write the lines

1. One short sentence per highlight. Keep it under 12 words.
2. Use contractions. Use a period where a person stops.
3. Open a chapter with a light word such as "First" or "Next" when it helps.
4. Do not make the voice spell a short form. Say the full term once.
5. The slide text is silent. Do not read it aloud.

## Checks

`check.mjs` prints the duration and the file size. It also:

1. Reads the corner marker in `out/ui.mp4` and compares it to each line start. The rendered MP4 crops that corner away. The limit is 150 ms (`MAX_OFFSET_MS`).
2. Measures loudness when the provider is not `silent`. The target is -16 LUFS.
3. Writes one JPEG per chapter in `out/stills/`.
4. Scans the project text for a pasted key. A hit fails the check.
5. Speech-to-text runs inside `voice.mjs` when `DEEPGRAM_API_KEY` is set and the provider is not `silent`.

## Example

`examples/desk-app` is a fake inbox. It uses the `silent` provider so the first run needs no key.

```bash
cd <skill>/examples/desk-app
npm install
npx playwright install chromium
node ../../scripts/build.mjs .
```

The video is `out/desk-demo.mp4`.
To use a real voice, change `voice.provider` and export the matching key.

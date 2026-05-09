# Street Interview AI Video Generator MVP

Local MVP for turning a street-interview brief into SOP-compliant shot prompts, keyframe approvals, provider-agnostic video jobs, and a 9:16 MP4 render.

The current campaign-ready path is a 30s luel.ai contributor ad:

- Topic: "If your phone videos could help train AI, should you get paid?"
- Audience: contributors, not enterprise buyers.
- Provider target: Google Veo 3.1 native audio.
- Export: 9:16 MP4 with captions, luel.ai brand bug, final card, normalized audio, and AI-generated disclosure.

## Run

```sh
npm start
```

Open `http://localhost:4317`.

## What Works Now

- `POST /briefs`: stores a normalized brief from the SOP's core questions.
- `POST /generations`: creates 4-6 planned shots, prompts, keyframe previews, and a cost estimate.
- `GET /generations/:id`: returns full generation state.
- `POST /generations/:id/approve-keyframes`: approves keyframes and renders a local mock MP4 through `ffmpeg`.
- `GET /generations/:id/download`: downloads the final MP4.
- Provider interface includes `mock`, `fal_kling`, `google_veo`, `runway`, `luma`, and `openai_sora`.
- `luel_30s` mode creates a 4-segment 29s Veo chain plus a 1s brand close for a fixed 30s final cut.
- `google_veo` is the live native-audio adapter scaffold for Veo 3.1 Fast/Standard through the Gemini API.

## Live Provider Notes

`mock` is the complete local path. `fal_kling` is the visual test adapter and uses fal's queue API when `FAL_KEY` is set. It keeps `generate_audio: false`, so it is not the recommended final provider for luel.ai.

`google_veo` is the preferred luel.ai final provider because Veo 3.1 supports native audio, 9:16 portrait output, reference images, and extension-style continuity. The app estimates both Fast draft and Standard final cost before launching paid jobs.

Runway, Luma, and Sora are intentionally scaffolded slots until credentials and final API policy choices are added.

## Local API Key Setup

Create a local `.env` file in this folder:

```sh
FAL_KEY=your_fal_key_here
GEMINI_API_KEY=your_gemini_key_here
```

The app reads `.env` on startup. Restart `npm start` after changing it. Do not commit `.env`; it is ignored by `.gitignore`.

## Tests

```sh
npm test
```

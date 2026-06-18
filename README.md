# Street Interview Video Generator

Local workflow app for generating vertical street-interview videos from a simple user idea.

Current pipeline:

1. User picks a visual preset or writes a custom first-frame idea.
2. Claude Sonnet expands that idea into a production-ready first-frame setup using the app's street-interview SOP.
3. GPT Image 2 generates a 9:16 first frame through the VectorEngine/OpenAI-compatible gateway.
4. The generated first frame is saved in the local first-frame library for reuse.
5. User writes or asks Claude to generate a short English street-interview script.
6. Omni-Flash-Ext receives the approved first frame and final script through APIMart and returns the final video.

Generated media and task state are stored under `.data/`, which is intentionally ignored by git.

Official Kled B-roll classification and MVP edit notes are in `docs/kled-broll-library.md`.

## Run

```sh
npm start
```

Open `http://127.0.0.1:4317`.

## Main Local API

- `POST /api/setups/expand`: uses Claude Sonnet to turn a rough visual idea into a structured first-frame setup and GPT Image prompt block.
- `POST /api/scripts/generate`: uses Claude Sonnet to write or polish a natural 10-second street-interview script.
- `POST /api/briefs`: stores the normalized visual brief.
- `POST /api/generations`: generates and stores the GPT Image first frame.
- `GET /api/first-frames`: lists reusable generated first frames.
- `POST /api/generations/:id/omni-video`: uploads the selected first frame to APIMart and submits an Omni-Flash-Ext image-to-video task.
- `GET /api/generations/:id`: refreshes generation state, including Omni task status and diagnostics.
- `GET /api/generations/:id/download`: downloads the completed MP4.
- `POST /api/vision/analyze-image`: analyzes a local frame or B-roll thumbnail through Gemini Vision for future edit-point and B-roll decisions.
- `POST /api/broll/plan`: samples a local interview video, asks Gemini Vision for full-screen B-roll insertion slots, and stores the decision JSON under `.data/generated/broll-plans/`.
- `GET /api/broll/kled-assets`: lists official Kled B-roll assets from `KLED_BROLL_DIR`.
- `POST /api/final-edits/mvp-broll`: creates the MVP publish edit: 10s interview A + 2.5s Gemini-selected Kled B-roll + 10s interview B.

## Environment

Create `.env.local` in this folder:

```sh
OPENAI_API_KEY=your_vectorengine_or_openai_compatible_key
OPENAI_BASE_URL=https://api.vectorengine.ai/v1
OPENAI_IMAGE_MODEL=gpt-image-2

GEMINI_VISION_API_KEY=your_separate_vectorengine_gemini_vision_key
GEMINI_VISION_BASE_URL=https://api.vectorengine.ai/v1
GEMINI_VISION_MODEL=gemini-3.1-pro-preview
GEMINI_VISION_FAST_MODEL=gemini-3.1-flash-preview
GEMINI_VISION_MAX_IMAGE_EDGE=768
GEMINI_VISION_JPEG_QUALITY=72
GEMINI_VISION_TEMPERATURE=0

OMNI_API_KEY=your_apimart_key
OMNI_BASE_URL=https://api.apimart.ai/v1
OMNI_MODEL=Omni-Flash-Ext

KLED_BROLL_DIR=/Users/abdullaababakre/Documents/kled ad broll
```

Optional settings:

```sh
SCRIPT_MODEL=claude-sonnet-4-6
OPENAI_IMAGE_SIZE=720x1280
OPENAI_IMAGE_QUALITY=medium
OPENAI_IMAGE_FORMAT=png
GENERATE_GPT_KEYFRAMES=0
PORT=4317
HOST=127.0.0.1
```

`.env`, `.env.local`, `.data/`, and `node_modules/` are ignored by git.

## Tests

```sh
npm test
```

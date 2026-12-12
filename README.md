# Street Interview Video Generator

A local web app for turning an interview idea into a short, vertical AI-generated street-interview video.

## Features

- Start with a visual preset or describe a scene. Optionally expand the setup with Claude.
- Generate and save a 9:16 first frame with a GPT Image-compatible provider.
- Write your own dialogue or draft it with Claude. Approve the frame and script before submitting an Omni image-to-video job.
- Track the job and download the finished MP4.
- Optionally analyze frames and plan B-roll with Gemini Vision, or assemble two interview clips with a full-screen B-roll insert using FFmpeg.

## Requirements

- Node.js 18 or newer and npm. There are no third-party npm dependencies.
- `ffmpeg` and `ffprobe` on your PATH for local video editing and the full test suite. Use an FFmpeg build with H.264 (`libx264`) support.
- For live generation, credentials for an OpenAI-compatible image gateway and APIMart. Claude setup and script generation also require that the image gateway serves the configured Claude model. Gemini Vision is optional.

## Quick start

```sh
git clone https://github.com/phoneuse-official/street-interview-video-generator.git
cd street-interview-video-generator
npm install --no-package-lock
npm start
```

Open <http://127.0.0.1:4317>. You can load the app without credentials, but live generation will not be available. To check that the server is running without calling a provider, run this in another terminal:

```sh
curl --fail --silent --show-error http://127.0.0.1:4317/api/health
```

The app has no authentication and its media APIs accept local file paths. Keep it on loopback; do not expose it to untrusted users or networks.

## Configuration

Copy `.env.example` to `.env.local`, fill in the credentials for the features you want, and restart the server. The server reads `.env` first and then applies `.env.local` overrides.

| Environment variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL` | Image generation and optional Claude requests share these credentials. The template uses VectorEngine; without a base URL the app uses `https://api.openai.com/v1`. Choose an endpoint that serves the models you configure. |
| `OPENAI_IMAGE_MODEL`, `OPENAI_IMAGE_SIZE`, `OPENAI_IMAGE_QUALITY`, `OPENAI_IMAGE_FORMAT` | Image model and output settings. Defaults: `gpt-image-2`, `720x1280`, `medium`, and `png`. |
| `SCRIPT_MODEL` | Model for setup expansion and script generation (default: `claude-sonnet-4-6`). |
| `GENERATE_GPT_KEYFRAMES` | Set to `0` or `false` to disable live keyframe generation. This does not create a first-frame file for Omni. |
| `OMNI_API_KEY`, `OMNI_BASE_URL`, `OMNI_MODEL` | APIMart key, endpoint, and image-to-video model (defaults: `https://api.apimart.ai/v1` and `Omni-Flash-Ext`). |
| `GEMINI_VISION_API_KEY`, `GEMINI_VISION_BASE_URL`, `GEMINI_VISION_MODEL`, `GEMINI_VISION_FAST_MODEL` | Optional Gemini Vision key, endpoint, and model settings. The default endpoint is VectorEngine. |
| `GEMINI_VISION_MAX_IMAGE_EDGE`, `GEMINI_VISION_JPEG_QUALITY`, `GEMINI_VISION_TEMPERATURE` | Optional Gemini image preprocessing and sampling settings. |
| `KLED_BROLL_DIR` | Optional directory of local, authorized B-roll clips. The library is empty if it is not configured. See [B-roll editing](docs/kled-broll-library.md). |
| `HOST`, `PORT`, `DATA_DIR` | Local bind address, port, and directory for generated media and job state (defaults: `127.0.0.1`, `4317`, and `.data`). |

Keep credentials and local media out of Git. Live requests send prompts or media to the configured providers and may incur charges. Use only media and likenesses you have permission to use.

## Example workflow

1. Start with a preset or describe a scene, such as two fictional people talking outside a coffee cart. Preset text works without local reference media; preset thumbnails are not bundled.
2. Select **Generate first frame**, review the result, then select **Use this frame**.
3. In the script editor, write a few speaker-labeled lines, or use **Generate script with Claude** and edit the result. For example:

   ```text
   Interviewer: What's your trick for waking up early?
   Interviewee: I put my alarm across the room.
   Interviewer: Does it work?
   Interviewee: It does if I don't trip over the laundry.
   ```

4. Continue to the video step and select **Generate video with Omni**. When the job completes, preview or download the MP4.

## Project structure

| Path | Contents |
| --- | --- |
| `public/` | Browser workflow and styles |
| `src/server.js` | Local HTTP server and API endpoints |
| `src/domain/` | Brief validation, prompts, shot plans, and B-roll planning |
| `src/providers/` | Image, video, and vision provider code |
| `src/video/` | FFmpeg rendering and assembly |
| `test/` | Node.js test suite |

## Contributing

Run `npm test` before submitting changes. The tests do not require live provider credentials. Include a regression test for behavior changes and leave generated files, private assets, and credentials out of patches.

## License

No project license is included yet. A public repository alone does not grant permission to use, modify, or redistribute its code or third-party media.

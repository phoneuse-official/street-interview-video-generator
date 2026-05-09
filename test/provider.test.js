const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { MockVideoProvider } = require("../src/providers/mockProvider");
const { FalKlingProvider, compactPromptForFal, MAX_PROMPT_CHARS, errorMessageFromFal, buildFalPayload } = require("../src/providers/falKlingProvider");
const {
  GoogleVeoProvider,
  buildGoogleVeoPayload,
  statusFromOperation,
  videoUriFromOperation,
  VEO_DRAFT_MODEL
} = require("../src/providers/googleVeoProvider");

test("mock provider exposes queued to running to completed states", () => {
  const provider = new MockVideoProvider();
  const shot = { id: "hook" };
  const job = provider.createVideoJob({ generationId: "gen_1", shot, now: 1_000 });

  assert.equal(provider.getJobStatus(job, 1_200).status, "queued");
  assert.equal(provider.getJobStatus(job, 2_200).status, "running");
  assert.equal(provider.getJobStatus(job, 4_000).status, "completed");
});

test("fal/Kling validates missing credentials and keyframe URLs", () => {
  const provider = new FalKlingProvider({ apiKey: "" });
  const validation = provider.validateInputs({
    shots: [{ id: "hook" }],
    keyframes: [{ shotId: "hook" }]
  });

  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((error) => error.includes("FAL_KEY")));
  assert.ok(validation.errors.some((error) => error.includes("imageUrl or localPath")));
});

test("fal/Kling accepts local keyframe paths when credentials are present", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "street-keyframe-"));
  const imagePath = path.join(dir, "frame.png");
  fs.writeFileSync(imagePath, Buffer.from("fake-image"));
  const provider = new FalKlingProvider({ apiKey: "test-key" });
  const validation = provider.validateInputs({
    shots: [{ id: "hook" }],
    keyframes: [{ shotId: "hook", localPath: imagePath }]
  });

  assert.equal(validation.ok, true);
});

test("fal/Kling compact prompt stays under model limit", () => {
  const shot = {
    title: "Hook frame",
    durationSec: 4,
    prompt: `${"Vertical 9:16 smartphone street interview. ".repeat(120)}\nSubject 1 -- Person being interviewed: candid.\nSubject 2 -- Interviewer: mic visible.\nNOBODY looks directly at the camera.`
  };
  const prompt = compactPromptForFal(shot);
  assert.ok(prompt.length <= MAX_PROMPT_CHARS);
  assert.match(prompt, /vertical 9:16/i);
  assert.match(prompt, /nobody looks/i);
});

test("fal/Kling error messages stringify validation details", () => {
  const message = errorMessageFromFal({
    detail: [{ msg: "String should have at most 2500 characters" }]
  });
  assert.equal(message, "String should have at most 2500 characters");
});

test("fal/Kling payload supports end frames and continuity elements", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "street-payload-"));
  const start = path.join(dir, "start.png");
  const end = path.join(dir, "end.png");
  fs.writeFileSync(start, Buffer.from("start-image"));
  fs.writeFileSync(end, Buffer.from("end-image"));

  const payload = buildFalPayload({
    shot: {
      id: "answer-start",
      title: "Answer starts",
      durationSec: 8,
      prompt: "Vertical 9:16 smartphone street interview. Continuity: use @Element1. Emotion: confident answer.",
      negativePrompt: "blur"
    },
    keyframe: {
      localPath: start,
      endLocalPath: end,
      elements: [{ localPath: start, referenceLocalPaths: [start] }]
    }
  });

  assert.equal(payload.duration, "8");
  assert.match(payload.start_image_url, /^data:image\/png;base64,/);
  assert.match(payload.end_image_url, /^data:image\/png;base64,/);
  assert.equal(payload.elements.length, 1);
  assert.ok(payload.prompt.length <= MAX_PROMPT_CHARS);
});

test("Google Veo validates credentials and dialogue-aware local inputs", () => {
  const provider = new GoogleVeoProvider({ apiKey: "" });
  const validation = provider.validateInputs({
    shots: [{ id: "luel-hook", prompt: "Native dialogue street interview." }],
    keyframes: [{ shotId: "luel-hook" }]
  });

  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((error) => error.includes("GEMINI_API_KEY")));
  assert.ok(validation.errors.some((error) => error.includes("local reference image")));
});

test("Google Veo payload supports image starts and extension video chaining", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "veo-payload-"));
  const imagePath = path.join(dir, "start.png");
  const videoPath = path.join(dir, "previous.mp4");
  fs.writeFileSync(imagePath, Buffer.from("start-image"));
  fs.writeFileSync(videoPath, Buffer.from("previous-video"));
  const shot = {
    id: "luel-hook",
    durationSec: 8,
    prompt: "Vertical 9:16 street interview with synchronized dialogue."
  };

  const firstPayload = buildGoogleVeoPayload({
    shot,
    keyframe: { localPath: imagePath, elements: [{ localPath: imagePath, referenceLocalPaths: [imagePath] }] },
    model: VEO_DRAFT_MODEL
  });
  const extensionPayload = buildGoogleVeoPayload({
    shot: { ...shot, id: "luel-trust", durationSec: 7 },
    keyframe: { extensionVideoPath: videoPath },
    model: VEO_DRAFT_MODEL
  });

  assert.equal(firstPayload.parameters.aspectRatio, "9:16");
  assert.equal(firstPayload.parameters.durationSeconds, "8");
  assert.ok(firstPayload.instances[0].image.inlineData.data);
  assert.equal(firstPayload.instances[0].referenceImages.length, 2);
  assert.ok(extensionPayload.instances[0].video.inlineData.data);
  assert.equal(extensionPayload.parameters.durationSeconds, undefined);
});

test("Google Veo maps long-running operation states and result URI", () => {
  assert.equal(statusFromOperation({ done: false }), "running");
  assert.equal(statusFromOperation({ done: true, error: { message: "blocked" } }), "failed");
  assert.equal(statusFromOperation({ done: true, response: {} }), "completed");
  assert.equal(
    videoUriFromOperation({
      response: { generateVideoResponse: { generatedSamples: [{ video: { uri: "https://example.com/video.mp4" } }] } }
    }),
    "https://example.com/video.mp4"
  );
});

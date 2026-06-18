const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { MockVideoProvider } = require("../src/providers/mockProvider");
const { createProvider, listProviders, OmniApimartProvider } = require("../src/providers");
const {
  OpenAIImageProvider,
  buildKeyframePrompt,
  imageGenerationUrl
} = require("../src/providers/openaiImageProvider");
const {
  GeminiVisionProvider,
  chatCompletionsUrl,
  parseChatResponse
} = require("../src/providers/geminiVisionProvider");

test("mock provider exposes queued to running to completed states", () => {
  const provider = new MockVideoProvider();
  const shot = { id: "hook" };
  const job = provider.createVideoJob({ generationId: "gen_1", shot, now: 1_000 });

  assert.equal(provider.getJobStatus(job, 1_200).status, "queued");
  assert.equal(provider.getJobStatus(job, 2_200).status, "running");
  assert.equal(provider.getJobStatus(job, 4_000).status, "completed");
});

test("provider registry exposes only the current workflow providers", () => {
  const providers = listProviders().map((provider) => provider.id);
  assert.deepEqual(providers, ["openai_image", "omni_apimart", "gemini_vision", "mock"]);
  assert.ok(createProvider("omni_apimart") instanceof OmniApimartProvider);
});

test("Omni provider documents APIMart-priced video generation", () => {
  const provider = new OmniApimartProvider();
  const estimate = provider.estimateCost([{ durationSec: 10 }]);
  assert.equal(estimate.provider, "omni_apimart");
  assert.equal(estimate.currency, "credits");
  assert.match(estimate.notes, /APIMart/i);
});

test("GPT Image keyframe provider writes base64 output for VectorEngine-compatible endpoint", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gpt-keyframe-"));
  const previousFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      json: async () => ({
        created: 1,
        data: [{ b64_json: Buffer.from("fake-png").toString("base64") }],
        quality: "medium",
        output_format: "png"
      })
    };
  };

  try {
    const provider = new OpenAIImageProvider({
      apiKey: "vector-key",
      baseUrl: "https://vectorengine.example/v1/",
      model: "gpt-image-2",
      size: "720x1280"
    });
    const result = await provider.generateKeyframe({
      generationId: "gen_1",
      brief: { brand: "KLED" },
      shot: {
        id: "hook",
        order: 1,
        title: "Hook frame",
        type: "two_shot",
        prompt: "Vertical 9:16 smartphone video frame grab. NOBODY looks directly at the camera."
      },
      mode: "single_test_shot",
      outputDir: dir
    });

    assert.equal(calls[0].url, "https://vectorengine.example/v1/images/generations");
    assert.equal(calls[0].options.headers.Authorization, "Bearer vector-key");
    const body = JSON.parse(calls[0].options.body);
    assert.equal(body.model, "gpt-image-2");
    assert.equal(body.size, "720x1280");
    assert.equal(body.output_format, "png");
    assert.match(body.prompt, /SOP shot prompt/);
    assert.equal(fs.readFileSync(result.localPath, "utf8"), "fake-png");
    assert.equal(result.previewUrl, "/generated/gen_1/keyframes/01-hook.png");
  } finally {
    global.fetch = previousFetch;
  }
});

test("GPT Image keyframe prompt keeps street interview image constraints", () => {
  const prompt = buildKeyframePrompt({
    brief: { brand: "STREETBEAT" },
    shot: {
      order: 1,
      title: "Hook",
      type: "two_shot",
      prompt: "Vertical 9:16 smartphone video frame grab. NO on-screen text."
    },
    mode: "single_test_shot"
  });

  assert.match(prompt, /photorealistic keyframe/i);
  assert.match(prompt, /Do not include captions/i);
  assert.match(prompt, /synthetic people/i);
  assert.match(prompt, /STREETBEAT/);
});

test("GPT Image generation URL trims base URL slashes", () => {
  assert.equal(imageGenerationUrl("https://gateway.example/v1///"), "https://gateway.example/v1/images/generations");
});

test("Gemini vision provider sends local images through multimodal chat", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gemini-vision-"));
  const imagePath = path.join(dir, "frame.jpg");
  spawnSync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=red:s=1200x800:d=0.1",
    "-frames:v",
    "1",
    imagePath
  ]);
  assert.ok(fs.existsSync(imagePath));
  const previousFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          model: "gemini-2.5-flash-nothinking",
          choices: [{ message: { content: "Two people are doing a street interview near a food truck." } }],
          usage: { total_tokens: 12 }
        })
    };
  };

  try {
    const provider = new GeminiVisionProvider({
      apiKey: "vision-key",
      baseUrl: "https://vectorengine.example/v1/",
      model: "gemini-2.5-flash-nothinking",
      maxImageEdge: 768,
      jpegQuality: 72
    });
    const result = await provider.analyzeImage({ imagePath, prompt: "Describe it." });

    assert.equal(calls[0].url, "https://vectorengine.example/v1/chat/completions");
    assert.equal(calls[0].options.headers.Authorization, "Bearer vision-key");
    const body = JSON.parse(calls[0].options.body);
    assert.equal(body.model, "gemini-2.5-flash-nothinking");
    assert.equal(body.messages[0].content[0].text, "Describe it.");
    assert.match(body.messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,/);
    assert.match(result.analysis, /street interview/);
    assert.equal(result.image.maxEdge, 768);
    assert.equal(result.image.jpegQuality, 72);
    assert.ok(result.image.bytes > 0);
  } finally {
    global.fetch = previousFetch;
  }
});

test("Gemini vision helpers parse gateway stream responses", () => {
  const text = [
    'data: {"choices":[{"delta":{"content":"street "}}]}',
    "",
    'data: {"choices":[{"delta":{"content":"interview"}}],"usage":{"total_tokens":4}}',
    "",
    "data: [DONE]"
  ].join("\n");

  assert.equal(chatCompletionsUrl("https://gateway.example/v1///"), "https://gateway.example/v1/chat/completions");
  assert.deepEqual(parseChatResponse(text), {
    content: "street interview",
    usage: { total_tokens: 4 },
    model: null,
    raw: { stream: true }
  });
});

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { loadDotEnv } = require("./env");
const { createId } = require("./id");
const { createStorage } = require("./storage");
const { normalizeBrief, validateBrief, assertRealPersonConsent, normalizeProvider } = require("./domain/briefSchema");
const { planShots, estimateDuration } = require("./domain/shotPlanner");
const { planBrollInsertions } = require("./domain/brollPlanner");
const { loadKledBrollLibrary, chooseKledBrollForMvp, DEFAULT_KLED_BROLL_DIR } = require("./domain/kledBrollLibrary");
const { createProvider, listProviders } = require("./providers");
const { OpenAIImageProvider } = require("./providers/openaiImageProvider");
const { GeminiVisionProvider } = require("./providers/geminiVisionProvider");
const { downloadUrlToFile, assembleMvpBrollEdit } = require("./video/assembler");

loadDotEnv();
loadDotEnv(path.join(process.cwd(), ".env.local"), { override: true });

const PORT = Number.parseInt(process.env.PORT || "4317", 10);
const HOST = process.env.HOST || "127.0.0.1";
const ROOT = path.join(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const storage = createStorage();
const GENERATED_DIR = path.join(storage.dataDir, "generated");
const imageProvider = new OpenAIImageProvider();
const visionProvider = new GeminiVisionProvider();
const DEFAULT_SCRIPT_MODEL = process.env.SCRIPT_MODEL || "claude-sonnet-4-6";
const OMNI_BASE_URL = String(process.env.OMNI_BASE_URL || process.env.APIMART_BASE_URL || "https://api.apimart.ai/v1").replace(/\/+$/, "");
const OMNI_MODEL = process.env.OMNI_MODEL || "Omni-Flash-Ext";
const KLED_BROLL_DIR = process.env.KLED_BROLL_DIR || DEFAULT_KLED_BROLL_DIR;

const REFERENCE_IMAGES = [
  {
    id: "kled-sidewalk",
    label: "Kled sidewalk interview",
    path: path.join(ROOT, ".data/generated/kled-i2v-safe-frame-1781736508693/keyframes/01-kled-sidehustle-safe-hook.png")
  },
  {
    id: "fruit-world",
    label: "Fruit world test",
    path: path.join(ROOT, ".data/generated/fruit-world-kled-frame-1781751272/keyframes/01-fruit-world-street-interview.png")
  },
  {
    id: "tiny-ceo",
    label: "Tiny CEO test",
    path: path.join(ROOT, ".data/generated/tiny-ceo-safe-kled-frame-1781752827/keyframes/01-safe-tiny-ceo-street-interview.png")
  }
];

function findReferenceImage(id) {
  return REFERENCE_IMAGES.find((item) => item.id === id) || null;
}

function normalizeGenerationMode(mode) {
  return "single_test_shot";
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload, null, 2));
}

function sendError(res, error) {
  sendJson(res, error.statusCode || 500, {
    error: error.code || "SERVER_ERROR",
    message: error.message
  });
}

function openAiBaseUrl() {
  return String(
    process.env.VECTORENGINE_OPENAI_BASE_URL ||
      process.env.VECTOR_ENGINE_OPENAI_BASE_URL ||
      process.env.VECTORENGINE_BASE_URL ||
      process.env.VECTOR_ENGINE_BASE_URL ||
      process.env.OPENAI_BASE_URL ||
      "https://api.openai.com/v1"
  ).replace(/\/+$/, "");
}

function openAiApiKey() {
  return (
    process.env.VECTORENGINE_API_KEY ||
    process.env.VECTOR_ENGINE_API_KEY ||
    process.env.OPENAI_API_KEY ||
    ""
  );
}

function omniApiKey() {
  return (
    process.env.OMNI_API_KEY ||
    process.env.APIMART_API_KEY ||
    process.env.GOOGLE_OMNI_API_KEY ||
    ""
  );
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        reject(new Error("Request body too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        error.statusCode = 400;
        reject(error);
      }
    });
  });
}

async function generateScript(req, res) {
  const body = await readBody(req);
  const apiKey = openAiApiKey();
  if (!apiKey) {
    sendJson(res, 422, {
      error: "SCRIPT_MODEL_NOT_CONFIGURED",
      message: "Set OPENAI_API_KEY or VectorEngine API credentials to generate scripts."
    });
    return;
  }

  const idea = String(body.idea || "").trim();
  const directScript = String(body.script || "").trim();
  const scene = String(body.scene || "").trim();
  const interviewer = String(body.interviewer || "").trim();
  const interviewee = String(body.interviewee || "").trim();
  const durationSec = Number.parseInt(body.durationSec || 10, 10);
  if (!idea && !directScript) {
    sendJson(res, 422, { error: "SCRIPT_INPUT_REQUIRED", message: "Provide an idea or a draft script." });
    return;
  }

  const response = await fetch(`${openAiBaseUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: body.model || DEFAULT_SCRIPT_MODEL,
      temperature: 0.72,
      max_tokens: 420,
      messages: [
        {
          role: "system",
          content:
            "You write natural English street interview scripts for AI video generation. Output only speaker-labeled dialogue lines. No narration, no stage directions, no markdown."
        },
        {
          role: "user",
          content: [
            `Target length: ${Number.isFinite(durationSec) ? durationSec : 10} seconds.`,
            scene ? `First-frame scene: ${scene}` : "",
            interviewer ? `Interviewer: ${interviewer}` : "",
            interviewee ? `Interviewee: ${interviewee}` : "",
            directScript
              ? `Polish this draft into natural spoken English, keeping the same intent:\n${directScript}`
              : `Idea:\n${idea}`,
            "Write a complete micro-story, not a one-question one-answer gag.",
            "For a 10 second clip, use 4 to 6 short dialogue turns and roughly 28 to 42 spoken words total.",
            "Include: a hook question, a specific answer, one quick follow-up or reaction, and a tiny payoff.",
            "If the idea is vague, invent believable concrete details instead of making the script shorter.",
            "Keep it casual, slightly funny, and believable. Do not add captions, camera notes, timestamps, or explanations."
          ]
            .filter(Boolean)
            .join("\n")
        }
      ]
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    sendJson(res, response.status, {
      error: data.error?.code || "SCRIPT_GENERATION_FAILED",
      message: data.error?.message || data.message || `Script generation failed with ${response.status}`
    });
    return;
  }

  sendJson(res, 200, {
    model: data.model || body.model || DEFAULT_SCRIPT_MODEL,
    script: data.choices?.[0]?.message?.content || "",
    usage: data.usage || null
  });
}

async function expandSetup(req, res) {
  const body = await readBody(req);
  const apiKey = openAiApiKey();
  if (!apiKey) {
    sendJson(res, 422, {
      error: "SCRIPT_MODEL_NOT_CONFIGURED",
      message: "Set OPENAI_API_KEY or VectorEngine API credentials to expand setups."
    });
    return;
  }

  const idea = String(body.idea || "").trim();
  const preset = body.preset || {};
  if (!idea && !preset.location) {
    sendJson(res, 422, { error: "SETUP_INPUT_REQUIRED", message: "Describe the first-frame idea or select a preset." });
    return;
  }

  const response = await fetch(`${openAiBaseUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: body.model || DEFAULT_SCRIPT_MODEL,
      temperature: 0.55,
      max_tokens: 760,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You convert rough street-interview visual ideas into production-ready first-frame prompts for GPT Image. Return strict JSON only."
        },
        {
          role: "user",
          content: [
            "Create a concise but detailed first-frame setup for a vertical 9:16 image-to-video street interview.",
            "Use this SOP:",
            "- One clean start frame for image-to-video generation, not a finished ad.",
            "- Real phone-shot TikTok/Reel frame, candid and grounded.",
            "- Medium two-shot from upper legs or waist to head.",
            "- Interviewer holds a plain black handheld microphone with a blank mic flag.",
            "- Interviewee holds a smartphone or naturally reacts to the mic.",
            "- Nobody looks directly into the camera.",
            "- No captions, subtitles, UI, watermarks, timestamps, readable brand signs, logos, or on-screen text.",
            "- Background must feel real: layered pedestrians, street clutter, vehicles/scooters/bikes, imperfect pavement, real light.",
            "- Avoid celebrity/public-figure likeness, model/influencer glamour, perfect faces, poster lighting, and ad polish.",
            "",
            `User idea: ${idea || "(none)"}`,
            `Selected preset: ${JSON.stringify(preset)}`,
            "",
            "Return JSON with exactly these string fields: frameIdea, interviewer, interviewee, location, lighting, vibe, customFramePrompt.",
            "customFramePrompt should be a ready-to-use GPT Image prompt paragraph/constraints block, not dialogue."
          ].join("\n")
        }
      ]
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    sendJson(res, response.status, {
      error: data.error?.code || "SETUP_EXPANSION_FAILED",
      message: data.error?.message || data.message || `Setup expansion failed with ${response.status}`
    });
    return;
  }

  const content = String(data.choices?.[0]?.message?.content || "{}")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  let setup;
  try {
    setup = JSON.parse(content);
  } catch (error) {
    sendJson(res, 502, { error: "SETUP_JSON_INVALID", message: "Claude did not return valid setup JSON.", raw: content });
    return;
  }

  sendJson(res, 200, {
    model: data.model || body.model || DEFAULT_SCRIPT_MODEL,
    setup,
    usage: data.usage || null
  });
}

function listFirstFrames(limit = 24) {
  const db = storage.read();
  return Object.values(db.generations || {})
    .filter((generation) => generation?.keyframes?.[0]?.previewUrl && generation?.keyframes?.[0]?.localPath)
    .filter((generation) => fs.existsSync(generation.keyframes[0].localPath))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, limit)
    .map((generation) => {
      const createdAt = generation.createdAt || generation.updatedAt || "";
      const location = generation.brief?.location || "Generated first frame";
      return {
        generationId: generation.id,
        previewUrl: generation.keyframes[0].previewUrl,
        label: location.length > 42 ? `${location.slice(0, 39)}...` : location,
        createdAt,
        createdLabel: createdAt ? new Date(createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Saved",
        brand: generation.brief?.brand || "",
        status: generation.status
      };
    });
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html";
  if (filePath.endsWith(".css")) return "text/css";
  if (filePath.endsWith(".js")) return "application/javascript";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".jpg") || filePath.endsWith(".jpeg")) return "image/jpeg";
  if (filePath.endsWith(".webp")) return "image/webp";
  if (filePath.endsWith(".mp4")) return "video/mp4";
  return "application/octet-stream";
}

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendJson(res, 404, { error: "NOT_FOUND" });
    return;
  }
  res.writeHead(200, { "Content-Type": contentType(filePath) });
  fs.createReadStream(filePath).pipe(res);
}

function keyframeSvg(generation, shot) {
  const palette = {
    hook: ["#2f5f73", "#f6cf7a"],
    question: ["#764c9e", "#f4a6c9"],
    answer: ["#3f7d5c", "#f5e6bd"],
    reaction: ["#b85c38", "#f7c46c"],
    cutaway: ["#6c6c52", "#b7d0a8"],
    outro: ["#2d2b35", "#c8b6ff"]
  }[shot.id] || ["#333", "#eee"];
  const safe = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960">
  <defs>
    <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="${palette[0]}"/>
      <stop offset="100%" stop-color="${palette[1]}"/>
    </linearGradient>
  </defs>
  <rect width="540" height="960" fill="url(#g)"/>
  <rect x="28" y="36" width="484" height="888" fill="rgba(0,0,0,0.16)" rx="8"/>
  <circle cx="190" cy="358" r="76" fill="rgba(255,255,255,0.78)"/>
  <circle cx="355" cy="350" r="68" fill="rgba(255,255,255,0.66)"/>
  <rect x="196" y="438" width="150" height="34" rx="17" fill="#101010"/>
  <rect x="276" y="404" width="84" height="52" rx="4" fill="#111"/>
  <text x="318" y="437" text-anchor="middle" fill="white" font-size="18" font-family="Arial, sans-serif" font-weight="700">${safe(generation.brief.brand)}</text>
  <text x="48" y="92" fill="white" font-size="24" font-family="Arial, sans-serif" font-weight="700">${safe(shot.order)}. ${safe(shot.title)}</text>
  <text x="48" y="820" fill="white" font-size="21" font-family="Arial, sans-serif">${safe(shot.type)} / ${safe(generation.provider)}</text>
  <text x="48" y="856" fill="white" font-size="18" font-family="Arial, sans-serif">SOP keyframe preview, approve before video spend</text>
</svg>`;
}

function makeKeyframes(generationId, shots, referenceImage = null) {
  return shots.map((shot) => ({
    shotId: shot.id,
    status: "ready_for_approval",
    previewUrl: referenceImage
      ? `/api/reference-images/${referenceImage.id}`
      : `/api/generations/${generationId}/keyframes/${shot.id}.svg`,
    imageUrl: null,
    localPath: referenceImage?.path || null,
    referenceImageId: referenceImage?.id || null
  }));
}

function generationDir(generation) {
  return path.join(GENERATED_DIR, generation.id);
}

function shouldGenerateKeyframes(providerId) {
  if (process.env.GENERATE_GPT_KEYFRAMES === "0") return false;
  if (process.env.GENERATE_GPT_KEYFRAMES === "false") return false;
  return providerId !== "mock" && imageProvider.configured();
}

function contentTypeForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

function resolveLocalMediaPath(filePath) {
  const requested = String(filePath || "").trim();
  if (!requested) return "";
  return path.isAbsolute(requested) ? requested : path.resolve(ROOT, requested);
}

function valueAtPath(source, pathParts) {
  let value = source;
  for (const part of pathParts) {
    value = value?.[part];
    if (value == null) return null;
  }
  return value;
}

function firstString(source, paths) {
  for (const pathParts of paths) {
    const value = valueAtPath(source, pathParts);
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function firstNumber(source, paths) {
  for (const pathParts of paths) {
    const value = valueAtPath(source, pathParts);
    const number = typeof value === "number" ? value : Number.parseFloat(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function normalizeOmniStatus(rawStatus) {
  const value = String(rawStatus || "").toLowerCase();
  if (["completed", "succeeded", "success", "finished", "done"].includes(value)) return "completed";
  if (["failed", "error", "canceled", "cancelled"].includes(value)) return "failed";
  if (["queued", "pending", "created", "submitted"].includes(value)) return "queued";
  return "running";
}

function omniErrorMessage(data, fallback) {
  return (
    data?.error?.message ||
    data?.error_message ||
    data?.errorMessage ||
    data?.fail_reason ||
    data?.failReason ||
    data?.failure_reason ||
    data?.data?.error?.message ||
    data?.data?.error_message ||
    data?.data?.fail_reason ||
    data?.data?.failure_reason ||
    data?.task?.error?.message ||
    data?.task?.error_message ||
    data?.task?.fail_reason ||
    data?.result?.error?.message ||
    data?.result?.error_message ||
    data?.result?.fail_reason ||
    (typeof data?.detail === "string" ? data.detail : null) ||
    data?.message ||
    data?.error ||
    data?.data?.message ||
    fallback
  );
}

function omniTaskId(data) {
  const direct = firstString(data, [
    ["task_id"],
    ["taskId"],
    ["id"],
    ["data", "task_id"],
    ["data", "taskId"],
    ["data", "id"],
    ["result", "task_id"],
    ["result", "id"]
  ]);
  if (direct) return direct;
  for (const pathParts of [["data"], ["result"], ["tasks"]]) {
    const value = valueAtPath(data, pathParts);
    if (Array.isArray(value)) {
      const id = value
        .map((item) => item?.task_id || item?.taskId || item?.id)
        .find((item) => typeof item === "string" && item.trim());
      if (id) return id.trim();
    }
  }
  return null;
}

function omniUploadedImageUrl(data) {
  return firstString(data, [
    ["url"],
    ["image_url"],
    ["imageUrl"],
    ["file_url"],
    ["data", "url"],
    ["data", "image_url"],
    ["data", "imageUrl"],
    ["data", "file_url"],
    ["result", "url"],
    ["result", "image_url"]
  ]);
}

function omniVideoUrl(data) {
  const direct = firstString(data, [
    ["video_url"],
    ["videoUrl"],
    ["url"],
    ["output_url"],
    ["data", "video_url"],
    ["data", "videoUrl"],
    ["data", "url"],
    ["data", "output_url"],
    ["data", "result", "video_url"],
    ["data", "result", "url"],
    ["result", "video_url"],
    ["result", "videoUrl"],
    ["result", "url"],
    ["output", "video_url"],
    ["output", "url"]
  ]);
  if (direct) return direct;
  for (const pathParts of [
    ["data", "videos"],
    ["videos"],
    ["result", "videos"],
    ["output", "videos"],
    ["data", "result", "videos"]
  ]) {
    const value = valueAtPath(data, pathParts);
    if (Array.isArray(value)) {
      const url = value.find((item) => typeof item === "string" && item.startsWith("http")) ||
        value
          .flatMap((item) => {
            const candidate = item?.url || item?.video_url || item?.videoUrl;
            return Array.isArray(candidate) ? candidate : [candidate];
          })
          .find((item) => typeof item === "string" && item.startsWith("http"));
      if (url) return url;
    }
  }
  return null;
}

function omniTaskStatus(data) {
  const direct = firstString(data, [["status"], ["data", "status"], ["task", "status"], ["result", "status"]]);
  if (direct) return direct;
  for (const pathParts of [["data"], ["result"], ["tasks"]]) {
    const value = valueAtPath(data, pathParts);
    if (Array.isArray(value)) {
      const status = value
        .map((item) => item?.status || item?.state)
        .find((item) => typeof item === "string" && item.trim());
      if (status) return status.trim();
    }
  }
  return null;
}

function buildOmniPrompt({ generation, script, durationSec }) {
  const keyframe = generation.keyframes?.[0] || {};
  return [
    "Use the image as the exact first frame. Continue as one continuous vertical smartphone street interview.",
    `Duration: about ${durationSec} seconds. Preserve the same people, wardrobe, street location, lighting, image quality, and phone-camera framing from the first frame.`,
    "",
    "Natural English dialogue with light city ambience, no music. The interviewer moves the black handheld microphone close to whoever is speaking. The speaker looks toward the other person or the microphone, never at the camera.",
    "Small natural motion only: blinking, tiny smile changes, slight weight shifts, subtle hand movement with the phone, and realistic handheld camera micro-shake. Keep the vibe chill and conversational, not acted or glossy.",
    "",
    "Exact dialogue only:",
    script,
    "",
    "No captions, no subtitles, no UI overlays, no readable background text, no logos except the existing mic flag if present, no watermarks.",
    keyframe.imagePrompt ? `First-frame continuity context:\n${String(keyframe.imagePrompt).slice(0, 1200)}` : ""
  ].filter(Boolean).join("\n");
}

async function uploadOmniImage(localPath) {
  const apiKey = omniApiKey();
  if (!apiKey) {
    const error = new Error("OMNI_API_KEY or APIMART_API_KEY is not configured.");
    error.statusCode = 422;
    throw error;
  }
  if (!localPath || !fs.existsSync(localPath)) {
    const error = new Error("A generated first-frame image file is required before submitting to Omni.");
    error.statusCode = 422;
    throw error;
  }

  const form = new FormData();
  const buffer = fs.readFileSync(localPath);
  form.append("file", new Blob([buffer], { type: contentTypeForFile(localPath) }), path.basename(localPath));
  const response = await fetch(`${OMNI_BASE_URL}/uploads/images`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(omniErrorMessage(data, `Omni image upload failed with ${response.status}`));
    error.statusCode = response.status;
    throw error;
  }
  const imageUrl = omniUploadedImageUrl(data);
  if (!imageUrl) {
    const error = new Error("Omni image upload response did not include an image URL.");
    error.statusCode = 502;
    throw error;
  }
  return { imageUrl, raw: data };
}

async function submitOmniVideo(req, res, id) {
  const body = await readBody(req);
  let generation = storage.getGeneration(id);
  if (!generation) return sendJson(res, 404, { error: "GENERATION_NOT_FOUND" });
  assertRealPersonConsent(generation.brief);

  const keyframe = generation.keyframes?.[0];
  const script = String(body.script || generation.brief?.outfitAction || "").trim();
  const durationSec = Math.min(Math.max(Number.parseInt(body.durationSec || 10, 10) || 10, 5), 15);
  if (!keyframe?.localPath) {
    return sendJson(res, 422, { error: "FIRST_FRAME_REQUIRED", message: "Generate a first frame before submitting to Omni." });
  }
  if (!script) {
    return sendJson(res, 422, { error: "SCRIPT_REQUIRED", message: "Generate or paste a script before submitting to Omni." });
  }

  const upload = await uploadOmniImage(keyframe.localPath);
  const prompt = buildOmniPrompt({ generation, script, durationSec });
  const payload = {
    model: body.model || OMNI_MODEL,
    prompt,
    duration: durationSec,
    resolution: body.resolution || "720p",
    aspect_ratio: "9:16",
    generation_type: "frame",
    image_urls: [upload.imageUrl]
  };

  const response = await fetch(`${OMNI_BASE_URL}/videos/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${omniApiKey()}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    sendJson(res, response.status, {
      error: "OMNI_SUBMIT_FAILED",
      message: omniErrorMessage(data, `Omni video submission failed with ${response.status}`),
      raw: data
    });
    return;
  }
  const taskId = omniTaskId(data);
  if (!taskId) {
    sendJson(res, 502, { error: "OMNI_TASK_ID_MISSING", message: "Omni did not return a task id.", raw: data });
    return;
  }

  generation.provider = "omni_apimart";
  generation.durationSec = durationSec;
  generation.status = "rendering";
  generation.omniJob = {
    id: taskId,
    provider: "omni_apimart",
    model: payload.model,
    status: "queued",
    progress: 10,
    prompt,
    payload,
    upload,
    rawSubmit: data,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  generation.videoJobs = [generation.omniJob];
  generation.finalVideoUrl = null;
  generation.errors = [];
  generation.updatedAt = new Date().toISOString();
  storage.saveGeneration(generation);
  sendJson(res, 200, { generation });
}

async function refreshOmniGeneration(generation) {
  const job = generation?.omniJob;
  if (!job || ["completed", "failed"].includes(job.status)) return generation;
  const response = await fetch(`${OMNI_BASE_URL}/tasks/${encodeURIComponent(job.id)}`, {
    headers: { Authorization: `Bearer ${omniApiKey()}` }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    generation.omniJob = {
      ...job,
      status: "failed",
      progress: job.progress || 0,
      error: omniErrorMessage(data, `Omni task poll failed with ${response.status}`),
      rawStatus: data,
      updatedAt: Date.now()
    };
    generation.status = "failed";
    generation.errors = [generation.omniJob.error];
    generation.videoJobs = [generation.omniJob];
    storage.saveGeneration(generation);
    return generation;
  }

  const rawStatus = omniTaskStatus(data);
  const status = normalizeOmniStatus(rawStatus);
  const progress = firstNumber(data, [["progress"], ["data", "progress"], ["task", "progress"], ["percentage"]]);
  const videoUrl = omniVideoUrl(data);
  generation.omniJob = {
    ...job,
    status: status === "completed" && videoUrl ? "completed" : status,
    progress: status === "completed" ? 100 : Math.max(job.progress || 10, progress ?? (status === "running" ? 55 : 20)),
    videoUrl: videoUrl || job.videoUrl || null,
    rawStatus: data,
    updatedAt: Date.now()
  };

  if (generation.omniJob.status === "completed") {
    const finalPath = path.join(generationDir(generation), "omni-final.mp4");
    await downloadUrlToFile(generation.omniJob.videoUrl, finalPath);
    generation.status = "completed";
    generation.finalVideoUrl = `/generated/${generation.id}/omni-final.mp4`;
    generation.assembly = { finalPath, durationSec: generation.durationSec, provider: "omni_apimart" };
    generation.remoteVideos = [
      {
        shotId: generation.shots?.[0]?.id || "omni",
        provider: "omni_apimart",
        url: generation.omniJob.videoUrl,
        localPath: finalPath,
        raw: data
      }
    ];
  } else if (generation.omniJob.status === "failed") {
    generation.status = "failed";
    generation.omniJob.error = omniErrorMessage(data, "Omni generation failed.");
    generation.errors = [generation.omniJob.error];
  } else {
    generation.status = "rendering";
  }
  generation.videoJobs = [generation.omniJob];
  generation.updatedAt = new Date().toISOString();
  storage.saveGeneration(generation);
  return generation;
}

async function generateGptKeyframes(generation) {
  if (!shouldGenerateKeyframes(generation.provider)) {
    return generation;
  }

  const outputDir = path.join(generationDir(generation), "keyframes");
  const generated = [];
  const errors = [];
  for (const shot of generation.shots) {
    try {
      generated.push(
        await imageProvider.generateKeyframe({
          generationId: generation.id,
          brief: generation.brief,
          shot,
          mode: generation.mode,
          outputDir
        })
      );
    } catch (error) {
      errors.push(`GPT Image keyframe for ${shot.id} failed: ${error.message}`);
    }
  }

  if (!generated.length) {
    generation.keyframeGeneration = {
      provider: imageProvider.id,
      model: imageProvider.model,
      status: "failed",
      errors
    };
    generation.warnings = [...(generation.warnings || []), ...errors];
    return generation;
  }

  const generatedByShot = new Map(generated.map((item) => [item.shotId, item]));
  generation.keyframes = generation.keyframes.map((keyframe) => {
    const generatedKeyframe = generatedByShot.get(keyframe.shotId);
    if (!generatedKeyframe) return keyframe;
    return {
      ...keyframe,
      status: "ready_for_approval",
      previewUrl: generatedKeyframe.previewUrl,
      localPath: generatedKeyframe.localPath,
      imageProvider: generatedKeyframe.provider,
      imageModel: generatedKeyframe.model,
      imagePrompt: generatedKeyframe.prompt
    };
  });
  generation.keyframeGeneration = {
    provider: imageProvider.id,
    model: imageProvider.model,
    status: errors.length ? "partial" : "completed",
    count: generated.length,
    size: imageProvider.size,
    quality: imageProvider.quality,
    outputFormat: imageProvider.outputFormat,
    errors
  };
  if (errors.length) generation.warnings = [...(generation.warnings || []), ...errors];
  return generation;
}

async function createBrief(req, res) {
  const body = await readBody(req);
  const brief = normalizeBrief({ ...body, id: createId("brief") });
  const validation = validateBrief(brief);
  if (!validation.valid) {
    sendJson(res, 422, validation);
    return;
  }
  storage.saveBrief(brief);
  sendJson(res, 201, { brief, warnings: validation.warnings });
}

async function createGeneration(req, res) {
  const body = await readBody(req);
  let brief = storage.getBrief(body.briefId);
  if (!brief) {
    sendJson(res, 404, { error: "BRIEF_NOT_FOUND" });
    return;
  }
  const providerId = normalizeProvider(body.provider || "mock");
  const mode = normalizeGenerationMode(body.mode);
  const referenceImage = findReferenceImage(body.referenceImageId) || findReferenceImage(REFERENCE_IMAGES[0]?.id) || REFERENCE_IMAGES[0];
  assertRealPersonConsent(brief);
  const shots = planShots(brief, {
    shotCount: body.shotCount || 1,
    minShotCount: 1
  });
  const provider = createProvider(providerId);
  const targetDurationSec = estimateDuration(shots);
  const generation = {
    id: createId("gen"),
    briefId: brief.id,
    brief,
    provider: providerId,
    mode,
    status: "awaiting_keyframe_approval",
    shots,
    keyframes: [],
    videoJobs: [],
    costEstimate: provider.estimateCost(shots, { mode, targetDurationSec }),
    durationSec: targetDurationSec,
    finalVideoUrl: null,
    remoteVideos: [],
    referenceImageId: referenceImage?.id || null,
    errors: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  generation.keyframes = makeKeyframes(generation.id, shots, referenceImage);
  await generateGptKeyframes(generation);
  storage.saveGeneration(generation);
  sendJson(res, 201, { generation });
}

async function refreshGeneration(generation) {
  if (generation?.omniJob && generation.status === "rendering") {
    return refreshOmniGeneration(generation);
  }
  return generation;
}

async function analyzeVisionImage(req, res) {
  const body = await readBody(req);
  const imagePath = resolveLocalMediaPath(body.imagePath);
  if (!imagePath || !fs.existsSync(imagePath)) {
    sendJson(res, 422, {
      error: "VISION_IMAGE_REQUIRED",
      message: "Provide imagePath for an existing local image file."
    });
    return;
  }

  const result = await visionProvider.analyzeImage({
    imagePath,
    prompt: body.prompt,
    maxTokens: Math.min(Math.max(Number.parseInt(body.maxTokens || 420, 10) || 420, 80), 1200)
  });
  sendJson(res, 200, {
    ...result,
    imagePath
  });
}

async function planBroll(req, res) {
  const body = await readBody(req);
  const videoPath = resolveLocalMediaPath(body.videoPath);
  if (!videoPath || !fs.existsSync(videoPath)) {
    sendJson(res, 422, {
      error: "BROLL_VIDEO_REQUIRED",
      message: "Provide videoPath for an existing local interview video file."
    });
    return;
  }
  const result = await planBrollInsertions({
    videoPath,
    outputRoot: path.join(GENERATED_DIR, "broll-plans"),
    visionProvider,
    script: String(body.script || ""),
    targetDurationSec: Math.min(Math.max(Number.parseInt(body.targetDurationSec || 20, 10) || 20, 8), 90),
    fps: Math.min(Math.max(Number.parseFloat(body.fps || 1) || 1, 0.25), 2),
    maxFrames: Math.min(Math.max(Number.parseInt(body.maxFrames || 12, 10) || 12, 3), 30),
    brollOptions: Array.isArray(body.brollOptions) ? body.brollOptions.map(String).slice(0, 20) : []
  });
  sendJson(res, 200, result);
}

async function listKledBrollAssets(req, res) {
  const library = await loadKledBrollLibrary({
    sourceDir: KLED_BROLL_DIR,
    workDir: path.join(GENERATED_DIR, "broll-library", "kled")
  });
  sendJson(res, 200, library);
}

async function createMvpBrollEdit(req, res) {
  const body = await readBody(req);
  const firstInterviewPath = resolveLocalMediaPath(body.firstInterviewPath);
  const secondInterviewPath = resolveLocalMediaPath(body.secondInterviewPath);
  if (!firstInterviewPath || !fs.existsSync(firstInterviewPath)) {
    sendJson(res, 422, { error: "FIRST_INTERVIEW_REQUIRED", message: "Provide firstInterviewPath for an existing local video." });
    return;
  }
  if (!secondInterviewPath || !fs.existsSync(secondInterviewPath)) {
    sendJson(res, 422, { error: "SECOND_INTERVIEW_REQUIRED", message: "Provide secondInterviewPath for an existing local video." });
    return;
  }

  const editId = createId("edit");
  const outputRoot = path.join(GENERATED_DIR, "final-edits", editId);
  const brollLibrary = await loadKledBrollLibrary({
    sourceDir: body.brollDir || KLED_BROLL_DIR,
    workDir: path.join(outputRoot, "broll-library")
  });
  const brollChoice = await chooseKledBrollForMvp({
    assets: brollLibrary.assets,
    script: String(body.script || ""),
    visionProvider: body.useVision === false ? null : visionProvider,
    baseInsertSec: Number.parseFloat(body.baseInsertSec || 10) || 10,
    brollDurationSec: Number.parseFloat(body.brollDurationSec || 2.5) || 2.5
  });
  const finalPath = path.join(outputRoot, "final-mvp-broll.mp4");
  const assembly = await assembleMvpBrollEdit({
    firstInterviewPath,
    secondInterviewPath,
    brollPath: brollChoice.selectedAsset.file,
    outputPath: finalPath,
    firstDurationSec: Number.parseFloat(body.firstDurationSec || 10) || 10,
    secondDurationSec: Number.parseFloat(body.secondDurationSec || 10) || 10,
    brollDurationSec: brollChoice.brollDurationSec,
    brollStartSec: brollChoice.decision.useStartSec || 0
  });
  const result = {
    id: editId,
    status: "completed",
    firstInterviewPath,
    secondInterviewPath,
    brollLibrary,
    brollChoice,
    assembly,
    finalVideoUrl: `/generated/final-edits/${editId}/final-mvp-broll.mp4`,
    createdAt: new Date().toISOString()
  };
  fs.writeFileSync(path.join(outputRoot, "edit.json"), JSON.stringify(result, null, 2));
  sendJson(res, 200, result);
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      providers: listProviders(),
      keyframeProvider: {
        id: imageProvider.id,
        label: imageProvider.label,
        configured: imageProvider.configured(),
        model: imageProvider.model,
        baseUrl: imageProvider.baseUrl,
        size: imageProvider.size,
        quality: imageProvider.quality,
        outputFormat: imageProvider.outputFormat,
        notes: imageProvider.configured()
          ? "GPT Image keyframes are generated before video approval for live video providers."
          : "Set VECTORENGINE_API_KEY and VECTORENGINE_OPENAI_BASE_URL, or OPENAI_API_KEY, to enable GPT Image keyframes."
      },
      visionProvider: {
        id: visionProvider.id,
        label: visionProvider.label,
        configured: visionProvider.configured(),
        model: visionProvider.model,
        fastModel: visionProvider.fastModel,
        baseUrl: visionProvider.baseUrl,
        maxImageEdge: visionProvider.maxImageEdge,
        jpegQuality: visionProvider.jpegQuality,
        temperature: visionProvider.temperature,
        notes: visionProvider.configured()
          ? "Gemini vision can analyze frames, B-roll, and edit points."
          : "Set GEMINI_VISION_API_KEY for the separate VectorEngine Gemini vision channel."
      },
      referenceImages: REFERENCE_IMAGES.map(({ id, label }) => ({ id, label }))
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/reference-images") {
    sendJson(res, 200, {
      images: REFERENCE_IMAGES.map(({ id, label }) => ({
        id,
        label,
        url: `/api/reference-images/${id}`
      }))
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/first-frames") {
    const limit = Math.min(Math.max(Number.parseInt(url.searchParams.get("limit") || "24", 10) || 24, 1), 60);
    sendJson(res, 200, { frames: listFirstFrames(limit) });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/scripts/generate") {
    await generateScript(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/setups/expand") {
    await expandSetup(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/vision/analyze-image") {
    await analyzeVisionImage(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/broll/plan") {
    await planBroll(req, res);
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/broll/kled-assets") {
    await listKledBrollAssets(req, res);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/final-edits/mvp-broll") {
    await createMvpBrollEdit(req, res);
    return;
  }
  if (req.method === "GET" && url.pathname.startsWith("/api/reference-images/")) {
    const id = decodeURIComponent(url.pathname.split("/").pop());
    const image = REFERENCE_IMAGES.find((item) => item.id === id);
    if (!image) return sendJson(res, 404, { error: "REFERENCE_IMAGE_NOT_FOUND" });
    serveFile(res, image.path);
    return;
  }
  if (req.method === "POST" && (url.pathname === "/briefs" || url.pathname === "/api/briefs")) {
    await createBrief(req, res);
    return;
  }
  if (req.method === "POST" && (url.pathname === "/generations" || url.pathname === "/api/generations")) {
    await createGeneration(req, res);
    return;
  }
  const generationMatch = url.pathname.match(/^\/(?:api\/)?generations\/([^/]+)$/);
  if (req.method === "GET" && generationMatch) {
    let generation = storage.getGeneration(generationMatch[1]);
    if (!generation) return sendJson(res, 404, { error: "GENERATION_NOT_FOUND" });
    generation = await refreshGeneration(generation);
    sendJson(res, 200, { generation });
    return;
  }
  const omniMatch = url.pathname.match(/^\/api\/generations\/([^/]+)\/omni-video$/);
  if (req.method === "POST" && omniMatch) {
    await submitOmniVideo(req, res, omniMatch[1]);
    return;
  }
  const downloadMatch = url.pathname.match(/^\/(?:api\/)?generations\/([^/]+)\/download$/);
  if (req.method === "GET" && downloadMatch) {
    const generation = storage.getGeneration(downloadMatch[1]);
    if (generation?.finalVideoUrl?.startsWith("http")) {
      res.writeHead(302, { Location: generation.finalVideoUrl });
      res.end();
      return;
    }
    if (generation?.finalVideoLocalPath && fs.existsSync(generation.finalVideoLocalPath)) {
      serveFile(res, generation.finalVideoLocalPath);
      return;
    }
    if (!generation?.assembly?.finalPath) return sendJson(res, 404, { error: "FINAL_VIDEO_NOT_READY" });
    serveFile(res, generation.assembly.finalPath);
    return;
  }
  const keyframeMatch = url.pathname.match(/^\/api\/generations\/([^/]+)\/keyframes\/([^/]+)\.svg$/);
  if (req.method === "GET" && keyframeMatch) {
    const generation = storage.getGeneration(keyframeMatch[1]);
    if (!generation) return sendJson(res, 404, { error: "GENERATION_NOT_FOUND" });
    const shot = generation.shots.find((item) => item.id === keyframeMatch[2]);
    if (!shot) return sendJson(res, 404, { error: "SHOT_NOT_FOUND" });
    res.writeHead(200, { "Content-Type": "image/svg+xml" });
    res.end(keyframeSvg(generation, shot));
    return;
  }
  sendJson(res, 404, { error: "NOT_FOUND" });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname === "/briefs" ||
      url.pathname === "/generations" ||
      url.pathname.startsWith("/generations/")
    ) {
      await handleApi(req, res, url);
      return;
    }
    if (url.pathname.startsWith("/generated/")) {
      const generatedPath = path.normalize(path.join(GENERATED_DIR, url.pathname.replace("/generated/", "")));
      if (!generatedPath.startsWith(GENERATED_DIR)) {
        sendJson(res, 403, { error: "FORBIDDEN" });
        return;
      }
      serveFile(res, generatedPath);
      return;
    }
    const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const filePath = path.normalize(path.join(PUBLIC_DIR, requestedPath));
    if (!filePath.startsWith(PUBLIC_DIR)) {
      sendJson(res, 403, { error: "FORBIDDEN" });
      return;
    }
    serveFile(res, filePath);
  } catch (error) {
    sendError(res, error);
  }
});

if (require.main === module) {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  server.listen(PORT, HOST, () => {
    console.log(`Street Interview Video Generator running at http://${HOST}:${PORT}`);
  });
}

module.exports = { server, REFERENCE_IMAGES };

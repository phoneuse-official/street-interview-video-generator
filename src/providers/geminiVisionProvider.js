const fs = require("node:fs");
const path = require("node:path");
const { runFfmpeg } = require("../video/assembler");

const DEFAULT_GEMINI_VISION_BASE_URL = "https://api.vectorengine.ai/v1";
const DEFAULT_GEMINI_VISION_MODEL = "gemini-3.1-pro-preview";
const DEFAULT_GEMINI_VISION_FAST_MODEL = "gemini-3.1-flash-preview";
const DEFAULT_GEMINI_VISION_MAX_IMAGE_EDGE = 768;
const DEFAULT_GEMINI_VISION_JPEG_QUALITY = 72;

function trimBaseUrl(baseUrl) {
  return String(baseUrl || "").replace(/\/+$/, "");
}

function chatCompletionsUrl(baseUrl) {
  return `${trimBaseUrl(baseUrl)}/chat/completions`;
}

async function prepareVisionImage({
  imagePath,
  outputDir,
  maxEdge = DEFAULT_GEMINI_VISION_MAX_IMAGE_EDGE,
  jpegQuality = DEFAULT_GEMINI_VISION_JPEG_QUALITY
}) {
  if (!imagePath || !fs.existsSync(imagePath)) {
    const error = new Error("A local image path is required for Gemini vision analysis.");
    error.statusCode = 422;
    throw error;
  }
  const dir = outputDir || path.join(path.dirname(imagePath), ".vision-cache");
  fs.mkdirSync(dir, { recursive: true });
  const safeBase = path.basename(imagePath).replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-");
  const outputPath = path.join(dir, `${safeBase}-${maxEdge}w-q${jpegQuality}.jpg`);

  await runFfmpeg([
    "-y",
    "-i",
    imagePath,
    "-vf",
    `scale='if(gt(iw,ih),min(${maxEdge},iw),-2)':'if(gt(ih,iw),min(${maxEdge},ih),-2)':force_original_aspect_ratio=decrease`,
    "-frames:v",
    "1",
    "-q:v",
    String(Math.max(2, Math.min(31, Math.round((100 - jpegQuality) / 3) + 2))),
    outputPath
  ]);

  return {
    localPath: outputPath,
    dataUrl: `data:image/jpeg;base64,${fs.readFileSync(outputPath).toString("base64")}`,
    maxEdge,
    jpegQuality,
    bytes: fs.statSync(outputPath).size
  };
}

function errorMessageFromChat(data, fallback) {
  if (data?.error?.message) return data.error.message;
  if (typeof data?.message === "string") return data.message;
  return fallback;
}

function parseSseContent(text) {
  let content = "";
  let usage = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    if (!line.startsWith("data: ")) continue;
    const chunk = line.slice(6).trim();
    if (!chunk || chunk === "[DONE]") continue;
    try {
      const data = JSON.parse(chunk);
      content += data.choices?.[0]?.delta?.content || data.choices?.[0]?.message?.content || "";
      usage = data.usage || usage;
    } catch {
      // Ignore malformed chunks from OpenAI-compatible gateways.
    }
  }
  return { content, usage };
}

function parseChatResponse(text) {
  try {
    const data = JSON.parse(text);
    return {
      content: data.choices?.[0]?.message?.content || "",
      usage: data.usage || null,
      model: data.model || null,
      raw: data
    };
  } catch {
    const parsed = parseSseContent(text);
    return {
      content: parsed.content,
      usage: parsed.usage,
      model: null,
      raw: { stream: true }
    };
  }
}

function extractJsonObject(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

class GeminiVisionProvider {
  constructor(options = {}) {
    this.id = "gemini_vision";
    this.label = "Gemini vision analyzer";
    this.apiKey =
      options.apiKey ||
      process.env.GEMINI_VISION_API_KEY ||
      process.env.VECTORENGINE_GEMINI_API_KEY ||
      process.env.VECTOR_ENGINE_GEMINI_API_KEY ||
      "";
    this.baseUrl =
      options.baseUrl ||
      process.env.GEMINI_VISION_BASE_URL ||
      process.env.VECTORENGINE_GEMINI_BASE_URL ||
      process.env.VECTOR_ENGINE_GEMINI_BASE_URL ||
      DEFAULT_GEMINI_VISION_BASE_URL;
    this.model = options.model || process.env.GEMINI_VISION_MODEL || DEFAULT_GEMINI_VISION_MODEL;
    this.fastModel = options.fastModel || process.env.GEMINI_VISION_FAST_MODEL || DEFAULT_GEMINI_VISION_FAST_MODEL;
    this.temperature = Number.parseFloat(options.temperature ?? process.env.GEMINI_VISION_TEMPERATURE ?? "0");
    this.maxImageEdge = Number.parseInt(options.maxImageEdge || process.env.GEMINI_VISION_MAX_IMAGE_EDGE || DEFAULT_GEMINI_VISION_MAX_IMAGE_EDGE, 10);
    this.jpegQuality = Number.parseInt(options.jpegQuality || process.env.GEMINI_VISION_JPEG_QUALITY || DEFAULT_GEMINI_VISION_JPEG_QUALITY, 10);
  }

  configured() {
    return Boolean(this.apiKey);
  }

  validateConfig() {
    const errors = [];
    if (!this.apiKey) errors.push("GEMINI_VISION_API_KEY is not configured.");
    if (!this.baseUrl) errors.push("Gemini vision API base URL is missing.");
    return { ok: errors.length === 0, errors };
  }

  async analyzeImage({ imagePath, prompt, maxTokens = 420, fast = false, json = false, outputDir }) {
    const validation = this.validateConfig();
    if (!validation.ok) {
      const error = new Error(validation.errors.join(" "));
      error.statusCode = 422;
      throw error;
    }
    const image = await prepareVisionImage({
      imagePath,
      outputDir,
      maxEdge: this.maxImageEdge,
      jpegQuality: this.jpegQuality
    });
    const model = fast ? this.fastModel : this.model;

    const response = await fetch(chatCompletionsUrl(this.baseUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        temperature: Number.isFinite(this.temperature) ? this.temperature : 0,
        max_tokens: maxTokens,
        ...(json ? { response_format: { type: "json_object" } } : {}),
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  prompt ||
                  "Describe this street-interview frame. Mention people, setting, camera framing, visual quality, and any obvious AI artifacts."
              },
              {
                type: "image_url",
                image_url: {
                  url: image.dataUrl
                }
              }
            ]
          }
        ]
      })
    });

    const text = await response.text();
    const parsed = parseChatResponse(text);
    if (!response.ok) {
      const error = new Error(errorMessageFromChat(parsed.raw, `Gemini vision request failed with ${response.status}`));
      error.statusCode = response.status;
      throw error;
    }

    return {
      provider: this.id,
      model: parsed.model || model,
      analysis: parsed.content,
      json: json ? extractJsonObject(parsed.content) : null,
      usage: parsed.usage,
      image
    };
  }
}

module.exports = {
  GeminiVisionProvider,
  DEFAULT_GEMINI_VISION_BASE_URL,
  DEFAULT_GEMINI_VISION_MODEL,
  DEFAULT_GEMINI_VISION_FAST_MODEL,
  DEFAULT_GEMINI_VISION_MAX_IMAGE_EDGE,
  DEFAULT_GEMINI_VISION_JPEG_QUALITY,
  chatCompletionsUrl,
  parseChatResponse,
  prepareVisionImage,
  extractJsonObject
};

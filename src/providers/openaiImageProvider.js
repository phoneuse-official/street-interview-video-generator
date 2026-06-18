const fs = require("node:fs");
const path = require("node:path");

const OPENAI_IMAGES_BASE = "https://api.openai.com/v1";
const DEFAULT_IMAGE_MODEL = "gpt-image-2";
const DEFAULT_IMAGE_SIZE = "720x1280";
const DEFAULT_IMAGE_QUALITY = "medium";
const DEFAULT_IMAGE_FORMAT = "png";

function trimBaseUrl(baseUrl) {
  return String(baseUrl || "").replace(/\/+$/, "");
}

function parseImageError(data, fallback) {
  if (!data) return fallback;
  if (data.error?.message) return data.error.message;
  if (typeof data.message === "string") return data.message;
  return fallback;
}

function imageGenerationUrl(baseUrl) {
  return `${trimBaseUrl(baseUrl)}/images/generations`;
}

function buildKeyframePrompt({ brief, shot, mode }) {
  return [
    "Generate one photorealistic keyframe image for a vertical 9:16 street interview video.",
    "This image is a clean start frame for image-to-video generation, not a finished ad.",
    "Do not include captions, subtitles, app UI, watermarks, timestamps, logos, or any on-screen text.",
    "Keep the composition suitable for a phone-shot TikTok or Instagram Reel.",
    mode === "luel_30s"
      ? "Use synthetic adults only; this is an AI-generated concept video, not a real testimonial."
      : "Use only authorized real-person references if the brief says real people are used.",
    "",
    `Brand context: ${brief.brand}.`,
    `Shot title: ${shot.order}. ${shot.title}.`,
    `Shot type: ${shot.type}.`,
    "",
    "SOP shot prompt:",
    shot.prompt,
    "",
    "Keyframe requirements:",
    "- Freeze the shot at a natural mid-conversation moment.",
    "- Preserve the exact interviewee, interviewer, setting, wardrobe, lighting, and phone-camera framing described above.",
    "- Nobody looks directly into the camera.",
    "- The microphone and street-interview setup should be readable without adding text."
  ].join("\n");
}

class OpenAIImageProvider {
  constructor(options = {}) {
    this.id = "openai_image";
    this.label = "GPT Image keyframe generator";
    this.apiKey =
      options.apiKey ||
      process.env.VECTORENGINE_API_KEY ||
      process.env.VECTOR_ENGINE_API_KEY ||
      process.env.OPENAI_API_KEY ||
      "";
    this.baseUrl =
      options.baseUrl ||
      process.env.VECTORENGINE_OPENAI_BASE_URL ||
      process.env.VECTOR_ENGINE_OPENAI_BASE_URL ||
      process.env.VECTORENGINE_BASE_URL ||
      process.env.VECTOR_ENGINE_BASE_URL ||
      process.env.OPENAI_BASE_URL ||
      OPENAI_IMAGES_BASE;
    this.model = options.model || process.env.OPENAI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;
    this.size = options.size || process.env.OPENAI_IMAGE_SIZE || DEFAULT_IMAGE_SIZE;
    this.quality = options.quality || process.env.OPENAI_IMAGE_QUALITY || DEFAULT_IMAGE_QUALITY;
    this.outputFormat = options.outputFormat || process.env.OPENAI_IMAGE_FORMAT || DEFAULT_IMAGE_FORMAT;
  }

  configured() {
    return Boolean(this.apiKey);
  }

  validateConfig() {
    const errors = [];
    if (!this.apiKey) {
      errors.push("VECTORENGINE_API_KEY or OPENAI_API_KEY is not configured for GPT Image keyframes.");
    }
    if (!this.baseUrl) errors.push("OpenAI-compatible image API base URL is missing.");
    return { ok: errors.length === 0, errors };
  }

  estimateCost(shots) {
    return {
      provider: this.id,
      currency: "USD",
      estimatedCents: null,
      display: `${shots.length} GPT Image keyframe${shots.length === 1 ? "" : "s"}`,
      images: shots.length,
      model: this.model,
      notes: "Image cost depends on GPT Image model, size, and quality in the VectorEngine/OpenAI account."
    };
  }

  async generateKeyframe({ generationId, brief, shot, mode, outputDir }) {
    const validation = this.validateConfig();
    if (!validation.ok) {
      const error = new Error(validation.errors.join(" "));
      error.statusCode = 422;
      throw error;
    }

    const prompt = buildKeyframePrompt({ brief, shot, mode });
    const response = await fetch(imageGenerationUrl(this.baseUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: this.model,
        prompt,
        n: 1,
        size: this.size,
        quality: this.quality,
        output_format: this.outputFormat
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(parseImageError(data, `GPT Image request failed with ${response.status}`));
      error.statusCode = response.status;
      throw error;
    }

    const b64 = data.data?.[0]?.b64_json;
    if (!b64) {
      const error = new Error("GPT Image response did not include data[0].b64_json.");
      error.statusCode = 502;
      throw error;
    }

    const extension = this.outputFormat === "jpeg" ? "jpg" : this.outputFormat;
    const fileName = `${String(shot.order || 0).padStart(2, "0")}-${shot.id}.${extension}`;
    const localPath = path.join(outputDir, fileName);
    fs.mkdirSync(path.dirname(localPath), { recursive: true });
    fs.writeFileSync(localPath, Buffer.from(b64, "base64"));

    return {
      shotId: shot.id,
      provider: this.id,
      model: this.model,
      prompt,
      localPath,
      previewUrl: `/generated/${generationId}/keyframes/${fileName}`,
      raw: {
        created: data.created,
        quality: data.quality,
        output_format: data.output_format,
        background: data.background
      }
    };
  }
}

module.exports = {
  OpenAIImageProvider,
  OPENAI_IMAGES_BASE,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_IMAGE_SIZE,
  DEFAULT_IMAGE_QUALITY,
  DEFAULT_IMAGE_FORMAT,
  buildKeyframePrompt,
  imageGenerationUrl,
  parseImageError
};

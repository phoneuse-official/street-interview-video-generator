const fs = require("node:fs");
const path = require("node:path");

const MODEL_ID = "fal-ai/kling-video/v3/standard/image-to-video";
const QUEUE_BASE = `https://queue.fal.run/${MODEL_ID}`;
const MAX_PROMPT_CHARS = 2400;

function mapFalStatus(status) {
  if (status === "IN_QUEUE") return "queued";
  if (status === "IN_PROGRESS") return "running";
  if (status === "COMPLETED") return "completed";
  return "failed";
}

function contentTypeForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

function imageInputForKeyframe(keyframe) {
  if (keyframe?.imageUrl) return keyframe.imageUrl;
  if (!keyframe?.localPath) return null;
  const buffer = fs.readFileSync(keyframe.localPath);
  return `data:${contentTypeForFile(keyframe.localPath)};base64,${buffer.toString("base64")}`;
}

function elementInputForFal(element) {
  if (element.videoUrl) return { video_url: element.videoUrl };
  const frontal = imageInputForKeyframe({
    imageUrl: element.frontalImageUrl,
    localPath: element.frontalLocalPath || element.localPath
  });
  const references = (element.referenceImageUrls || [])
    .concat(element.referenceLocalPaths || [])
    .map((item) =>
      imageInputForKeyframe(
        typeof item === "string" && fs.existsSync(item)
          ? { localPath: item }
          : { imageUrl: item }
      )
    )
    .filter(Boolean);
  if (!frontal) return null;
  return {
    frontal_image_url: frontal,
    reference_image_urls: references.length ? references : [frontal]
  };
}

function errorMessageFromFal(data, fallback) {
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail
      .map((item) => item.msg || item.message || JSON.stringify(item))
      .join(" ");
  }
  if (data.detail && typeof data.detail === "object") return JSON.stringify(data.detail);
  if (typeof data.error === "string") return data.error;
  if (data.error && typeof data.error === "object") return JSON.stringify(data.error);
  return fallback;
}

function compactPromptForFal(shot) {
  const source = shot.prompt || "";
  const lines = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const important = lines.filter((line) => {
    const lower = line.toLowerCase();
    return (
      lower.includes("vertical 9:16") ||
      lower.includes("subject 1") ||
      lower.includes("person being interviewed") ||
      lower.includes("subject 2") ||
      lower.includes("interviewer") ||
      lower.includes("environment") ||
      lower.includes("lighting") ||
      lower.includes("camera") ||
      lower.includes("continuity") ||
      lower.includes("emotion") ||
      lower.includes("action") ||
      lower.includes("eye-line") ||
      lower.includes("hard continuity lock") ||
      lower.includes("background lock") ||
      lower.includes("wardrobe") ||
      lower.includes("outfit") ||
      lower.includes("shirt") ||
      lower.includes("jacket") ||
      lower.includes("road") ||
      lower.includes("sidewalk") ||
      lower.includes("background extras") ||
      lower.includes("vibe") ||
      lower.includes("nobody looks") ||
      lower.includes("only ") ||
      lower.includes("smartphone") ||
      lower.includes("mic") ||
      lower.includes("real smartphone")
    );
  });

  const opener = [
    `Create a vertical 9:16 realistic smartphone street interview video shot.`,
    `Shot: ${shot.title}. Duration ${shot.durationSec}s. Camera: handheld phone, slight natural shake, candid framing.`
  ].join("\n");
  const motion = `Motion: subtle natural human movement, microphone hand adjusts slightly, subjects react mid-conversation, background pedestrians or venue crowd move softly.`;
  const hardRules = `Hard rules: nobody looks at camera; no captions, UI, overlays, play buttons, progress bars, studio look, beauty filter, fake bokeh, or heavy color grade. Keep the mic/interviewer visible and the scene authentic.`;
  const budgetForBody = MAX_PROMPT_CHARS - opener.length - motion.length - hardRules.length - 6;
  const body = important.join("\n").slice(0, Math.max(0, budgetForBody));

  return [
    opener,
    body,
    `Motion: subtle natural human movement, microphone hand adjusts slightly, subjects react mid-conversation, background pedestrians or venue crowd move softly.`,
    `Hard rules: nobody looks at camera; no captions, UI, overlays, play buttons, progress bars, studio look, beauty filter, fake bokeh, or heavy color grade. Keep the mic/interviewer visible and the scene authentic.`
  ]
    .filter(Boolean)
    .join("\n");
}

class FalKlingProvider {
  constructor(options = {}) {
    this.id = "fal_kling";
    this.label = "fal Kling v3 Image-to-Video";
    this.apiKey = options.apiKey || process.env.FAL_KEY || "";
  }

  validateInputs({ shots = [], keyframes = [] } = {}) {
    const errors = [];
    if (!this.apiKey) errors.push("FAL_KEY is not configured on the server.");
    for (const shot of shots) {
      const keyframe = keyframes.find((item) => item.shotId === shot.id);
      if (!keyframe?.imageUrl && !keyframe?.localPath) {
      errors.push(`Shot ${shot.id} needs a public imageUrl or localPath keyframe for fal/Kling.`);
      }
      if (keyframe?.localPath && !fs.existsSync(keyframe.localPath)) {
        errors.push(`Shot ${shot.id} local keyframe file does not exist.`);
      }
    }
    return {
      ok: errors.length === 0,
      errors,
      warnings: [
        "fal/Kling requires keyframe image URLs or supported data URIs; localhost URLs are not publicly reachable from fal."
      ]
    };
  }

  estimateCost(shots) {
    const seconds = shots.reduce((sum, shot) => sum + shot.durationSec, 0);
    return {
      provider: this.id,
      currency: "USD",
      estimatedCents: null,
      display: "Provider-priced",
      seconds,
      notes: "fal pricing can vary by model and settings; confirm in fal dashboard before paid jobs."
    };
  }

  async createVideoJob({ shot, keyframe }) {
    const payload = buildFalPayload({ shot, keyframe });
    const response = await fetch(QUEUE_BASE, {
      method: "POST",
      headers: {
        Authorization: `Key ${this.apiKey}`,
        "Content-Type": "application/json",
        "X-Fal-No-Retry": "1"
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(errorMessageFromFal(data, `fal request failed with ${response.status}`));
      error.statusCode = response.status;
      throw error;
    }
    return {
      id: data.request_id,
      provider: this.id,
      shotId: shot.id,
      status: "queued",
      progress: 10,
      external: data,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  async getJobStatus(job) {
    const statusUrl = job.external?.status_url || `${QUEUE_BASE}/requests/${job.id}/status`;
    const response = await fetch(`${statusUrl}${statusUrl.includes("?") ? "&" : "?"}logs=1`, {
      headers: { Authorization: `Key ${this.apiKey}` }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(errorMessageFromFal(data, `fal status failed with ${response.status}`));
      error.statusCode = response.status;
      throw error;
    }
    const status = mapFalStatus(data.status);
    return {
      ...job,
      status,
      progress: status === "queued" ? 20 : status === "running" ? 65 : 100,
      external: { ...job.external, status: data },
      updatedAt: Date.now()
    };
  }

  async downloadResult(job) {
    const responseUrl = job.external?.response_url || `${QUEUE_BASE}/requests/${job.id}/response`;
    const response = await fetch(responseUrl, {
      headers: { Authorization: `Key ${this.apiKey}` }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(errorMessageFromFal(data, `fal result failed with ${response.status}`));
      error.statusCode = response.status;
      throw error;
    }
    return {
      jobId: job.id,
      provider: this.id,
      videoUrl: data.video?.url || null,
      raw: data
    };
  }
}

function buildFalPayload({ shot, keyframe }) {
  const startImageUrl = imageInputForKeyframe(keyframe);
  const payload = {
    prompt: compactPromptForFal(shot),
    start_image_url: startImageUrl,
    duration: String(Math.min(Math.max(shot.durationSec, 3), 15)),
    generate_audio: false,
    negative_prompt: shot.negativePrompt,
    cfg_scale: 0.5
  };
  const endImageUrl = imageInputForKeyframe({
    imageUrl: keyframe?.endImageUrl,
    localPath: keyframe?.endLocalPath
  });
  if (endImageUrl) payload.end_image_url = endImageUrl;
  const elements = (keyframe?.elements || []).map(elementInputForFal).filter(Boolean);
  if (elements.length) payload.elements = elements.slice(0, 7);
  return payload;
}

module.exports = {
  FalKlingProvider,
  MODEL_ID,
  compactPromptForFal,
  MAX_PROMPT_CHARS,
  errorMessageFromFal,
  buildFalPayload,
  imageInputForKeyframe
};
